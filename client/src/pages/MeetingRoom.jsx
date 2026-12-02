import { useEffect, useState, useMemo, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { X, Code2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { cn } from '../lib/cn.js';
import { getSocket } from '../lib/socket.js';
import { api } from '../lib/api.js';
import { useLocalMedia } from '../hooks/useLocalMedia.js';
import { useWebRTC } from '../hooks/useWebRTC.js';
import VideoGrid from '../components/meeting/VideoGrid.jsx';
import Toolbar from '../components/meeting/Toolbar.jsx';
import CodeEditor from '../components/meeting/CodeEditor.jsx';
import ChatPanel from '../components/meeting/ChatPanel.jsx';

export default function MeetingRoom() {
  const { roomId } = useParams();
  return <MeetingSession key={roomId} roomId={roomId} />;
}

function MeetingSession({ roomId }) {
  const navigate = useNavigate();
  const { user, socketToken } = useAuth();
  const socket = useMemo(() => getSocket(socketToken), [socketToken]);

  const [meeting, setMeeting] = useState(null);
  const [meetingError, setMeetingError] = useState('');
  const [roomReady, setRoomReady] = useState(false);
  const activeRoom = meeting?.roomId === roomId;
  const userId = user?.id;
  const [participantMeta, setParticipantMeta] = useState({}); // socketId -> { user, isMicMuted, isCameraOff }
  const [panel, setPanel] = useState(() => window.matchMedia('(min-width: 768px)').matches ? 'editor' : null);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [displayStream, setDisplayStream] = useState(null); // set while screen-sharing, shown in local tile
  const screenStreamRef = useRef(null);
  const shareRequest = useRef(0);

  const { stream: localStream, isMuted, isCameraOff, toggleMic, toggleCamera, error: mediaError } = useLocalMedia(activeRoom);
  const { remoteStreams, replaceVideoTrack } = useWebRTC(socket, roomId, localStream);

  useEffect(() => {
    const controller = new AbortController();
    setMeetingError('');
    api.get(`/meetings/${roomId}`, { signal: controller.signal, timeout: 45000 })
      .then(({ data }) => { if (!controller.signal.aborted) setMeeting(data.meeting); })
      .catch((err) => { if (!controller.signal.aborted) setMeetingError(err.message); });
    return () => controller.abort();
  }, [roomId]);

  useEffect(() => {
    if (!activeRoom || !userId) return;

    const handleSocketConnect = () => socket.emit('join-room', { roomId });
    const handleSocketDisconnect = () => {
      setRoomReady(false);
      setParticipantMeta({});
    };
    const handleRoomError = ({ message }) => {
      setRoomReady(false);
      setMeeting(null);
      setMeetingError(message || 'Meeting is unavailable.');
    };

    const handleRoomParticipants = (participants = []) => {
      setParticipantMeta(Object.fromEntries(participants.filter((p) => p?.socketId && p.user)
        .map(({ socketId, user: participantUser }) => [socketId, { user: participantUser }])));
      setRoomReady(true);
    };

    const handleUserJoined = ({ socketId, user: joinedUser }) => {
      setParticipantMeta((prev) => ({ ...prev, [socketId]: { user: joinedUser } }));
      toast(`${joinedUser.name} joined`, { icon: '👋' });
    };

    const handleUserLeft = ({ socketId, user: leftUser }) => {
      setParticipantMeta((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
      if (leftUser?.name) toast(`${leftUser.name} left`, { icon: '👋' });
    };

    const handleMicToggle = ({ socketId, isMuted: muted }) => {
      setParticipantMeta((prev) => ({
        ...prev,
        [socketId]: { ...prev[socketId], isMicMuted: muted },
      }));
    };

    const handleCameraToggle = ({ socketId, isCameraOff: off }) => {
      setParticipantMeta((prev) => ({
        ...prev,
        [socketId]: { ...prev[socketId], isCameraOff: off },
      }));
    };

    socket.on('room-participants', handleRoomParticipants);
    socket.on('user-joined', handleUserJoined);
    socket.on('user-left', handleUserLeft);
    socket.on('mic-toggle', handleMicToggle);
    socket.on('camera-toggle', handleCameraToggle);
    socket.on('connect', handleSocketConnect);
    socket.on('disconnect', handleSocketDisconnect);
    socket.on('room-error', handleRoomError);
    if (socket.connected) handleSocketConnect();
    else socket.connect();

    return () => {
      if (socket.connected) socket.emit('leave-room');
      setRoomReady(false);
      socket.off('room-participants', handleRoomParticipants);
      socket.off('user-joined', handleUserJoined);
      socket.off('user-left', handleUserLeft);
      socket.off('mic-toggle', handleMicToggle);
      socket.off('camera-toggle', handleCameraToggle);
      socket.off('connect', handleSocketConnect);
      socket.off('disconnect', handleSocketDisconnect);
      socket.off('room-error', handleRoomError);
      socket.disconnect();
    };
  }, [activeRoom, userId, socket, roomId]);

  useEffect(() => {
    if (!roomReady) return;
    socket.emit('mic-toggle', { roomId, isMuted });
    socket.emit('camera-toggle', { roomId, isCameraOff: isCameraOff && !isSharingScreen });
  }, [socket, roomId, roomReady, isMuted, isCameraOff, isSharingScreen]);

  const participants = Object.entries(participantMeta).map(([socketId, meta]) => ({
    socketId,
    stream: remoteStreams[socketId],
    user: meta.user,
    isMicMuted: meta.isMicMuted,
    isCameraOff: meta.isCameraOff,
  }));

  useEffect(() => () => {
    shareRequest.current += 1;
    screenStreamRef.current?.getTracks().forEach((track) => track.stop());
    screenStreamRef.current = null;
    void replaceVideoTrack(null);
  }, [roomId, replaceVideoTrack]);

  const stopScreenShare = () => {
    shareRequest.current += 1;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setDisplayStream(null);
    setIsSharingScreen(false);

    void replaceVideoTrack(null);
    if (socket.connected) socket.emit('screen-share', { roomId, isSharing: false });
  };

  const handleToggleScreenShare = async () => {
    if (isSharingScreen) {
      stopScreenShare();
      return;
    }

    const id = ++shareRequest.current;
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error('This browser does not support screen sharing.');
      return;
    }

    try {
      const captured = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = captured.getVideoTracks()[0];
      if (id !== shareRequest.current || !screenTrack) {
        captured.getTracks().forEach((track) => track.stop());
        return;
      }

      screenStreamRef.current = captured;
      setDisplayStream(captured);
      setIsSharingScreen(true);
      screenTrack.onended = stopScreenShare;
      const results = await replaceVideoTrack(screenTrack);
      if (id !== shareRequest.current) return;
      if (socket.connected) socket.emit('screen-share', { roomId, isSharing: true });
      if (results.some((result) => result.status === 'rejected')) toast.error('Some participants may not receive your screen.');
      else toast.success('Screen sharing started');

    } catch {
      if (id === shareRequest.current) toast('Screen sharing was not started.');
    }
  };

  const handleLeave = () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    navigate('/dashboard');
  };

  if (meetingError) {
    return <main className="flex min-h-dvh items-center justify-center bg-background p-6"><div className="max-w-sm rounded-2xl border border-border bg-white p-6"><h1 className="text-xl font-bold text-text">Unable to open meeting</h1><p className="mt-2 text-sm text-text-secondary">{meetingError}</p><Link className="mt-4 inline-block font-semibold text-primary" to="/dashboard">Return to dashboard</Link></div></main>;
  }
  if (!activeRoom) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background" role="status" aria-label="Loading meeting">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-primary" />
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-[#fffaf4]">
      <header className="flex min-h-[68px] shrink-0 items-center justify-between border-b border-[#eee4d8] bg-white px-4 sm:px-6">
        <div>
          <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fff0e9] text-primary"><Code2 className="h-4 w-4"/></span><div><p className="text-sm font-semibold text-text">{meeting.title}</p><p className="text-xs text-text-muted">Room · {roomId}</p></div></div>
        </div>
        <span role="status" className="ml-3 max-w-[46%] rounded-full bg-[#f2ece4] px-2.5 py-1 text-center text-xs font-semibold text-text-secondary">{roomReady ? 'Connected' : 'Connecting…'}</span>
      </header>
      {mediaError && <p className="border-b border-[#eee4d8] bg-[#fff5dc] px-4 py-2 text-xs text-[#604614]" role="status">Microphone or camera unavailable. You can still use chat and the editor.</p>}

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          <VideoGrid
            localStream={displayStream || localStream}
            localUser={user}
            isMuted={isMuted}
            isCameraOff={isCameraOff && !displayStream}
            participants={participants}
          />
        </div>

        {panel && (
          <div
            className={cn(
              'flex flex-col border-[#eee4d8] bg-white',
              // Mobile: full-screen overlay above everything else.
              // Desktop (md+): fixed-width side panel, in normal flow.
              'fixed inset-0 z-50 md:static md:z-auto md:w-96 md:shrink-0 md:border-l'
            )}
          >
            <div className="flex items-center justify-between border-b border-[#eee4d8] bg-[#fffaf4] px-4 py-3">
              <span className="text-xs font-bold uppercase tracking-[.14em] text-text-muted">
                {panel === 'editor' ? 'Code Editor' : 'Chat'}
              </span>
              <button type="button" aria-label="Close side panel" onClick={() => setPanel(null)} className="rounded-lg p-2 text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-primary">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              {panel === 'editor' ? (
                <CodeEditor socket={socket} roomId={roomId} initialCode={meeting.code} initialLanguage={meeting.language} roomReady={roomReady} />
              ) : (
                <ChatPanel socket={socket} roomId={roomId} currentUser={user} roomReady={roomReady} />
              )}
            </div>
          </div>
        )}
      </div>

      <Toolbar
        isMuted={isMuted}
        isCameraOff={isCameraOff}
        isSharingScreen={isSharingScreen}
        onToggleMic={toggleMic}
        hasMic={Boolean(localStream?.getAudioTracks().length)}
        onToggleCamera={toggleCamera}
        hasCamera={Boolean(localStream?.getVideoTracks().length)}
        onToggleScreenShare={handleToggleScreenShare}
        onLeave={handleLeave}
        panel={panel}
        onToggleChat={() => setPanel((p) => (p === 'chat' ? null : 'chat'))}
        onToggleEditor={() => setPanel((p) => (p === 'editor' ? null : 'editor'))}
        roomId={roomId}
      />
    </div>
  );
}
