import { useState, useRef, useEffect } from 'react';

export function SuperAdminDigiAI({ invoke, currentContext = {}, onDataChanged }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Hello! I'm **DIGI**, your AI assistant for Digiworld. You can ask me how many client sites are active, check prospect trial expirations, ask about traffic stats, or paste raw client text for me to parse."
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const triggerRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [triggerPosition, setTriggerPosition] = useState(null);

  useEffect(() => {
    try {
      const savedPosition = window.localStorage.getItem('superadmin-digi-ai-position');
      if (!savedPosition) return;
      const parsedPosition = JSON.parse(savedPosition);
      if (Number.isFinite(parsedPosition.x) && Number.isFinite(parsedPosition.y)) {
        setTriggerPosition(parsedPosition);
      }
    } catch (positionError) {
      console.warn('Unable to load DIGI launcher position:', positionError);
    }
  }, []);

  useEffect(() => {
    if (!triggerPosition) return undefined;
    const clampTriggerPosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const maxX = Math.max(8, window.innerWidth - trigger.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - trigger.offsetHeight - 8);
      setTriggerPosition((current) => {
        if (!current) return current;
        const clamped = {
          x: Math.min(Math.max(8, current.x), maxX),
          y: Math.min(Math.max(8, current.y), maxY),
        };
        if (clamped.x === current.x && clamped.y === current.y) return current;
        return clamped;
      });
    };
    window.addEventListener('resize', clampTriggerPosition);
    clampTriggerPosition();
    return () => window.removeEventListener('resize', clampTriggerPosition);
  }, [triggerPosition]);

  const handleTriggerPointerDown = (event) => {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleTriggerPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 6) return;
    drag.moved = true;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const maxX = Math.max(8, window.innerWidth - trigger.offsetWidth - 8);
    const maxY = Math.max(8, window.innerHeight - trigger.offsetHeight - 8);
    setTriggerPosition({
      x: Math.min(Math.max(8, drag.originX + deltaX), maxX),
      y: Math.min(Math.max(8, drag.originY + deltaY), maxY),
    });
  };

  const handleTriggerPointerUp = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.moved) return;
    suppressClickRef.current = true;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nextPosition = { x: rect.left, y: rect.top };
    setTriggerPosition(nextPosition);
    try {
      window.localStorage.setItem('superadmin-digi-ai-position', JSON.stringify(nextPosition));
    } catch (positionError) {
      console.warn('Unable to save DIGI launcher position:', positionError);
    }
  };

  const handleTriggerClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setIsOpen(true);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  const handleSend = async (e) => {
    e?.preventDefault();
    const prompt = input.trim();
    if (!prompt || loading) return;

    const userMessage = { role: 'user', content: prompt };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const res = await invoke({
        action: 'digi_chat',
        prompt,
        history: messages,
        current_context: currentContext
      });

      if (res?.reply) {
        setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
        if (res.updated_site_id && typeof onDataChanged === 'function') {
          onDataChanged(res.updated_site_id);
        }
      } else {
        throw new Error(res?.error || 'No response from DIGI.');
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Sorry, I encountered an issue: ${err.message}` }
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="digi-floating-wrapper">
      {!isOpen && (
        <button
          ref={triggerRef}
          type="button"
          className={`digi-floating-trigger${dragRef.current?.moved ? ' is-dragging' : ''}`}
          style={triggerPosition ? {
            position: 'fixed',
            right: 'auto',
            bottom: 'auto',
            left: `${triggerPosition.x}px`,
            top: `${triggerPosition.y}px`,
          } : undefined}
          onPointerDown={handleTriggerPointerDown}
          onPointerMove={handleTriggerPointerMove}
          onPointerUp={handleTriggerPointerUp}
          onPointerCancel={handleTriggerPointerUp}
          onClick={handleTriggerClick}
          aria-label="Open DIGI AI Assistant"
          title="Drag to move or click to open DIGI AI Assistant"
        >
          <svg
            className="digi-robot-icon"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path d="M12 3v2.25M8 3h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="4" y="6" width="16" height="14" rx="4" stroke="currentColor" strokeWidth="1.8" />
            <path d="M4 11H2.75M21.25 11H20M8.5 13h.01M15.5 13h.01M9 17h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      )}

      {isOpen && (
        <div className="digi-chat-window" role="dialog" aria-label="DIGI AI Assistant">
          <div className="digi-chat-header">
            <div className="digi-chat-header-info">
              <span className="digi-avatar">D</span>
              <div>
                <strong>DIGI AI Assistant</strong>
                <small>Digiworld Operations &bull; Claude 3.5</small>
              </div>
            </div>
            <button
              type="button"
              className="digi-chat-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Close DIGI Chat"
            >
              &times;
            </button>
          </div>

          <div className="digi-chat-messages">
            {messages.map((msg, i) => (
              <div key={i} className={`digi-message-bubble ${msg.role}`}>
                <div className="digi-message-content">
                  {msg.content.split('\n').map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
                </div>
              </div>
            ))}
            {loading && (
              <div className="digi-message-bubble assistant loading">
                <span className="digi-typing-dots">
                  <span>.</span><span>.</span><span>.</span>
                </span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form className="digi-chat-input-form" onSubmit={handleSend}>
            <input
              type="text"
              placeholder="Ask DIGI (e.g. How many sites are active?)..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
            <button type="submit" disabled={!input.trim() || loading} aria-label="Send">
              &uarr;
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
export default SuperAdminDigiAI;
