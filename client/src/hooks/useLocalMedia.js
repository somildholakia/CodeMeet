import { useEffect, useRef, useState } from 'react';

export function useLocalMedia(enabled) {
  const [stream, setStream] = useState(null);
  const [isMuted, setIsMuted] = useState(true);
  const [isCameraOff, setIsCameraOff] = useState(true);
  const [error, setError] = useState(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) {
      setError('This browser cannot access a camera or microphone.');
      return;
    }

    async function requestMedia() {
      let mediaStream;
      let error;
      for (const constraints of [{ video: true, audio: true }, { video: false, audio: true }, { video: true, audio: false }]) {
        if (cancelled) return;
        try {
          mediaStream = await devices.getUserMedia(constraints);
          break;
        } catch (reason) {
          error ||= reason;
          if (reason?.name === 'NotAllowedError' || reason?.name === 'SecurityError') break;
        }
      }
      if (cancelled) {
        mediaStream?.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!mediaStream) {
        setError(error?.message || 'Camera and microphone access is unavailable.');
        return;
      }
      streamRef.current = mediaStream;
      setStream(mediaStream);
      setIsMuted(!mediaStream.getAudioTracks().some((track) => track.enabled));
      setIsCameraOff(!mediaStream.getVideoTracks().some((track) => track.enabled));
    }

    void requestMedia();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [enabled]);

  const toggleMic = () => {
    const track = streamRef.current?.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') return null;
    track.enabled = !track.enabled;
    setIsMuted(!track.enabled);
    return !track.enabled;
  };

  const toggleCamera = () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || track.readyState === 'ended') return null;
    track.enabled = !track.enabled;
    setIsCameraOff(!track.enabled);
    return !track.enabled;
  };

  return { stream, isMuted, isCameraOff, toggleMic, toggleCamera, error };
}
