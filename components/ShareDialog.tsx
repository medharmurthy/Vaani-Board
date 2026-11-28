import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, Link, Share2, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface ShareDialogProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  status: { state: 'idle' | 'connecting' | 'live' | 'offline'; message?: string };
}

export function ShareDialog({ isOpen, onClose, roomId, status }: ShareDialogProps) {
  const [baseUrl, setBaseUrl] = useState(window.location.origin);
  const [copyStatus, setCopyStatus] = useState('');
  const linkRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeRef.current?.focus();
    const controller = new AbortController();
    if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
      fetch('/api/network-info', { signal: controller.signal })
        .then(response => response.ok ? response.json() : null)
        .then(data => {
          if (data?.primaryUrl && data.primaryIp !== 'localhost') setBaseUrl(data.primaryUrl);
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) setCopyStatus('');
  }, [isOpen, roomId]);

  if (!isOpen) return null;
  const shareUrl = new URL('/', baseUrl);
  shareUrl.searchParams.set('room', roomId);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl.href);
      setCopyStatus('Link copied.');
    } catch {
      linkRef.current?.select();
      setCopyStatus('Link selected. Press Ctrl+C or Command+C to copy.');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/40 p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="share-title"
        className="w-full max-w-md rounded-3xl bg-white p-5 text-slate-900 shadow-xl"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Share2 aria-hidden="true" className="text-blue-700" />
            <h2 id="share-title" className="text-lg font-bold">Share the live board</h2>
          </div>
          <button ref={closeRef} type="button" aria-label="Close sharing" onClick={onClose}
            className="grid size-12 place-items-center rounded-full hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        {status.state !== 'live' ? (
          <p role="status" className="mt-4 text-sm text-slate-700">
            {status.message || 'Connecting to the classroom server…'}
          </p>
        ) : (
          <div className="mt-2 space-y-4">
            <p className="text-sm text-slate-700">
              Students can view updates and try quizzes in their browser without signing in.
            </p>
            <div className="mx-auto w-fit rounded-2xl border border-slate-200 p-3">
              <QRCodeSVG value={shareUrl.href} size={160} level="M" title="Scan to join the board" />
            </div>
            <label className="block text-sm font-semibold" htmlFor="student-board-link">Student link</label>
            <div className="flex gap-2">
              <input ref={linkRef} id="student-board-link" type="url" readOnly value={shareUrl.href}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-sm" />
              <button type="button" onClick={copyLink}
                className="flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white">
                {copyStatus === 'Link copied.' ? <CheckCircle2 size={16} /> : <Copy size={16} />}
                Copy link
              </button>
            </div>
            <p role="status" className="min-h-5 text-sm text-slate-700">{copyStatus}</p>
            {baseUrl !== window.location.origin && (
              <p className="flex items-center gap-2 text-sm text-slate-700">
                <Link size={16} aria-hidden="true" /> Students on the same local network can open this link.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
