import { useEffect, useRef, useState } from 'react';
import { MicOff, UserRound } from 'lucide-react';

export default function VideoTile({ stream, name, muted, isSelf, isMicMuted, isCameraOff }) {
  const videoRef = useRef(null);
  const [hasVideo, setHasVideo] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const subscribed = new Set();
    const refresh = () => {
      const tracks = stream?.getVideoTracks() ?? [];
      for (const track of tracks) if (!subscribed.has(track)) {
        subscribed.add(track);
        for (const event of ['mute', 'unmute', 'ended']) track.addEventListener(event, refresh);
      }
      setHasVideo(tracks.some((track) => track.readyState === 'live' && !track.muted));
    };
    video.srcObject = stream ?? null;
    stream?.addEventListener('addtrack', refresh);
    stream?.addEventListener('removetrack', refresh);
    refresh();
    return () => {
      stream?.removeEventListener('addtrack', refresh);
      stream?.removeEventListener('removetrack', refresh);
      for (const track of subscribed) for (const event of ['mute', 'unmute', 'ended']) track.removeEventListener(event, refresh);
      video.srcObject = null;
    };
  }, [stream]);
  const initials=(name||'G').split(' ').map(part=>part[0]).join('').slice(0,2).toUpperCase();
  return <div className="relative aspect-video overflow-hidden rounded-2xl border border-[#e8ded2] bg-[#e8e1d7] shadow-sm">
    <video ref={videoRef} autoPlay playsInline muted={muted} className={`h-full w-full object-cover transition-opacity duration-200 ${hasVideo&&!isCameraOff?'opacity-100':'opacity-0'}`}/>
    {(!hasVideo||isCameraOff)&&<div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#e6dafa] via-[#f9e6dc] to-[#d8eee0]"><div className="flex h-16 w-16 items-center justify-center rounded-[1.5rem] border border-white/70 bg-white/75 text-lg font-bold text-[#685b75] shadow-lg">{initials||<UserRound className="h-6 w-6"/>}</div></div>}
    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-[#28231f]/75 to-transparent px-3 pb-3 pt-8"><span className="truncate text-xs font-semibold text-white">{name||'Guest'} {isSelf?'(You)':''}</span>{isMicMuted&&<span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#d94358] text-white"><MicOff className="h-3.5 w-3.5"/></span>}</div>
  </div>;
}
