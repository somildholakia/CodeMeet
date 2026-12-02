import { useCallback, useEffect, useRef, useState } from 'react';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    ...(import.meta.env.VITE_TURN_URL
      ? [{
          urls: import.meta.env.VITE_TURN_URL,
          username: import.meta.env.VITE_TURN_USERNAME,
          credential: import.meta.env.VITE_TURN_CREDENTIAL,
        }]
      : []),
  ],
  iceCandidatePoolSize: 10,
};

export function useWebRTC(socket, roomId, localStream) {
  const [remoteStreams, setRemoteStreams] = useState({});
  const peersRef = useRef({});
  const pendingIceRef = useRef({});
  const makingOfferRef = useRef({});
  const receiveStreams = useRef({});
  const localTracks = useRef({ audio: null, video: null });
  const screenTrack = useRef(null);

  const removePeer = useCallback((socketId) => {
    const pc = peersRef.current[socketId];
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
      delete peersRef.current[socketId];
    }

    delete receiveStreams.current[socketId];
    delete pendingIceRef.current[socketId];
    delete makingOfferRef.current[socketId];

    setRemoteStreams((prev) => {
      if (!prev[socketId]) return prev;
      const next = { ...prev };
      delete next[socketId];
      return next;
    });
  }, []);

  const createPeer = useCallback(
    (socketId) => {
      if (!socketId || socketId === socket?.id) return null;
      if (peersRef.current[socketId]) return peersRef.current[socketId];

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current[socketId] = pc;
      pendingIceRef.current[socketId] = [];

      pc.ontrack = (event) => {
        const stream = receiveStreams.current[socketId] ||= new MediaStream();
        if (!stream.getTrackById(event.track.id)) stream.addTrack(event.track);
        setRemoteStreams((prev) => ({ ...prev, [socketId]: stream }));
      };

      pc.onicecandidate = ({ candidate }) => {
        if (candidate) {
          socket.emit('webrtc-ice-candidate', {
            to: socketId,
            candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          pc.restartIce?.();
        } else if (pc.connectionState === 'closed') {
          removePeer(socketId);
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          pc.restartIce?.();
        }
      };

      return pc;
    },
    [removePeer, socket]
  );

  const flushPendingIce = useCallback(async (socketId) => {
    const pc = peersRef.current[socketId];
    const pending = pendingIceRef.current[socketId] || [];

    if (!pc?.remoteDescription) return;

    for (const candidate of pending) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (error) {
        console.debug('Ignoring stale ICE candidate:', error);
      }
    }

    pendingIceRef.current[socketId] = [];
  }, []);

  const createAndSendOffer = useCallback(async (socketId) => {
    const pc = peersRef.current[socketId] || createPeer(socketId);
    if (!pc || makingOfferRef.current[socketId]) return;

    makingOfferRef.current[socketId] = true;
    try {
      if (pc.getTransceivers().length === 0) {
        pc.addTransceiver(localTracks.current.audio || 'audio', { direction: 'sendrecv' });
        pc.addTransceiver(screenTrack.current || localTracks.current.video || 'video', { direction: 'sendrecv' });
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc-offer', {
        to: socketId,
        offer: pc.localDescription,
      });
    } catch (error) {
      console.error('Unable to create WebRTC offer:', error);
    } finally {
      makingOfferRef.current[socketId] = false;
    }
  }, [createPeer, socket]);

  useEffect(() => {
    if (!socket || !roomId || !globalThis.RTCPeerConnection) return;

    const handleParticipants = (participants = []) => {
      participants.forEach((participant) => {
        const id = typeof participant === 'string' ? participant : participant?.socketId;
        if (!id) return;
        createPeer(id);
        void createAndSendOffer(id);
      });
    };

    const handleOffer = async ({ from, offer }) => {
      try {
        const pc = createPeer(from);
        if (!pc) return;

        const polite = socket.id > from;

        if (pc.signalingState !== 'stable') {
          if (!polite) return;
          await pc.setLocalDescription({ type: 'rollback' });
        }

        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIce(from);
        for (const transceiver of pc.getTransceivers()) {
          const kind = transceiver.receiver.track.kind;
          const track = kind === 'video' ? screenTrack.current || localTracks.current.video : localTracks.current.audio;
          transceiver.direction = 'sendrecv';
          if (track) await transceiver.sender.replaceTrack(track);
        }

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        socket.emit('webrtc-answer', {
          to: from,
          answer: pc.localDescription,
        });
      } catch (error) {
        console.error('WebRTC offer handling failed:', error);
      }
    };

    const handleAnswer = async ({ from, answer }) => {
      try {
        const pc = peersRef.current[from];
        if (!pc) return;

        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushPendingIce(from);
      } catch (error) {
        console.error('WebRTC answer handling failed:', error);
      }
    };

    const handleIceCandidate = async ({ from, candidate }) => {
      try {
        const pc = peersRef.current[from] || createPeer(from);
        if (!pc) return;

        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          pendingIceRef.current[from] ||= [];
          pendingIceRef.current[from].push(candidate);
        }
      } catch (error) {
        console.error('WebRTC ICE candidate handling failed:', error);
      }
    };

    const handleUserLeft = ({ socketId }) => removePeer(socketId);
    const handleDisconnect = () => Object.keys(peersRef.current).forEach(removePeer);


    socket.on('room-participants', handleParticipants);
    socket.on('webrtc-offer', handleOffer);
    socket.on('webrtc-answer', handleAnswer);
    socket.on('webrtc-ice-candidate', handleIceCandidate);
    socket.on('user-left', handleUserLeft);
    socket.on('disconnect', handleDisconnect);

    return () => {
      socket.off('room-participants', handleParticipants);
      socket.off('webrtc-offer', handleOffer);
      socket.off('webrtc-answer', handleAnswer);
      socket.off('webrtc-ice-candidate', handleIceCandidate);
      socket.off('user-left', handleUserLeft);
      socket.off('disconnect', handleDisconnect);

      Object.keys(peersRef.current).forEach((id) => removePeer(id));
    };
  }, [createAndSendOffer, createPeer, flushPendingIce, removePeer, roomId, socket]);

  const replaceTrackByKind = useCallback(async (kind, track) => {
    return Promise.allSettled(Object.values(peersRef.current).map(async (pc) => {
      const media = pc.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === kind);
      if (media) await media.sender.replaceTrack(track);
    }));
  }, []);

  useEffect(() => {
    localTracks.current = {
      audio: localStream?.getAudioTracks()[0] ?? null,
      video: localStream?.getVideoTracks()[0] ?? null,
    };
    void replaceTrackByKind('audio', localTracks.current.audio);
    if (!screenTrack.current) void replaceTrackByKind('video', localTracks.current.video);
  }, [localStream, replaceTrackByKind]);

  const replaceVideoTrack = useCallback((newTrack) => {
    screenTrack.current = newTrack;
    return replaceTrackByKind('video', newTrack || localTracks.current.video);
  }, [replaceTrackByKind]);

  return { remoteStreams, replaceVideoTrack, peerConnections: peersRef };
}
