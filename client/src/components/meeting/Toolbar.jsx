import { Mic, MicOff, Video, VideoOff, ScreenShare, PhoneOff, Link2, MessageSquare, Code2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn } from '../../lib/cn.js';

function ToolbarButton({ active, pressed, danger, onClick, children, label, disabled }) {
  return <button type="button" onClick={onClick} disabled={disabled} aria-pressed={pressed} aria-label={label} title={label} className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary', danger?'bg-[#f45d3e] text-white shadow-md shadow-[#f45d3e]/20 hover:bg-[#df492e]':active?'bg-[#ffe4df] text-[#d94358]':'bg-white text-[#6f655d] ring-1 ring-[#eee4d8] hover:bg-[#fff0e9] hover:text-primary')}>
    {children}
  </button>;
}

export default function Toolbar({ isMuted, isCameraOff, isSharingScreen, hasMic, hasCamera, panel, onToggleMic, onToggleCamera, onToggleScreenShare, onLeave, onToggleChat, onToggleEditor, roomId }) {
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(new URL('/meeting/' + encodeURIComponent(roomId), window.location.origin).href);
      toast.success('Room link copied');
    } catch {
      toast.error('Could not copy. Share the room URL from your address bar.');
    }
  };
  return <div aria-label="Meeting controls" role="group" className="flex shrink-0 items-center justify-start gap-2 overflow-x-auto border-t border-[#eee4d8] bg-white/95 px-3 py-3 sm:justify-center sm:gap-3 sm:px-4">
    <ToolbarButton active={isMuted} pressed={!isMuted} disabled={!hasMic} onClick={onToggleMic} label={hasMic?'Microphone':'Microphone unavailable'}>{isMuted?<MicOff className="h-5 w-5"/>:<Mic className="h-5 w-5"/>}</ToolbarButton>
    <ToolbarButton active={isCameraOff} pressed={!isCameraOff} disabled={!hasCamera} onClick={onToggleCamera} label={hasCamera?'Camera':'Camera unavailable'}>{isCameraOff?<VideoOff className="h-5 w-5"/>:<Video className="h-5 w-5"/>}</ToolbarButton>
    <ToolbarButton active={isSharingScreen} pressed={isSharingScreen} onClick={onToggleScreenShare} label="Share screen"><ScreenShare className="h-5 w-5"/></ToolbarButton>
    <span className="mx-1 h-7 w-px shrink-0 bg-[#eee4d8]"/>
    <ToolbarButton active={panel==='editor'} pressed={panel==='editor'} onClick={onToggleEditor} label="Code editor"><Code2 className="h-5 w-5"/></ToolbarButton>
    <ToolbarButton active={panel==='chat'} pressed={panel==='chat'} onClick={onToggleChat} label="Chat"><MessageSquare className="h-5 w-5"/></ToolbarButton>
    <ToolbarButton onClick={copyLink} label="Copy room link"><Link2 className="h-5 w-5"/></ToolbarButton>
    <span className="mx-1 h-7 w-px shrink-0 bg-[#eee4d8]"/>
    <ToolbarButton danger onClick={onLeave} label="Leave meeting"><PhoneOff className="h-5 w-5"/></ToolbarButton>
  </div>;
}
