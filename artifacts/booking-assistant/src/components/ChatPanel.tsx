import { useEffect, useRef } from "react";
import type { ChatMessage } from "@workspace/api-client-react/src/generated/api.schemas";

export function ChatPanel({
  messages,
  onSendMessage,
  isSending,
}: {
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  isSending: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const text = formData.get("message") as string;
    if (text.trim() && !isSending) {
      onSendMessage(text.trim());
      e.currentTarget.reset();
    }
  };

  const handleChipClick = (text: string) => {
    if (!isSending) {
      onSendMessage(text);
    }
  };

  const showChips = messages.length <= 1;

  return (
    <section className="chat fade-rise" style={{ animationDelay: ".08s" }}>
      <div className="chat-head">
        <h1>Booking a visit</h1>
        <div className="status">
          <span className="pip"></span> Assistant online
        </div>
      </div>

      <div className="thread-container" ref={scrollRef}>
        {messages.map((msg) => (
          <div key={msg.id} className={`msg ${msg.role}`}>
            {msg.role === "ai" && (
              <div className={`avatar ${msg.liveStatus ? "breathing" : ""}`}></div>
            )}
            {msg.liveStatus ? (
              <div className="live-status">
                <span className="pulse"></span>
                {msg.text}
              </div>
            ) : (
              <div className={`bubble ${msg.safety ? "safety" : ""}`}>
                {msg.eyebrow && <span className="eyebrow">{msg.eyebrow}</span>}
                {msg.text}
              </div>
            )}
          </div>
        ))}
        {isSending && (
          <div className="msg ai">
            <div className="avatar breathing"></div>
            <div className="bubble">
              <div className="typing">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          </div>
        )}
      </div>

      {showChips && (
        <div className="chips">
          <button
            disabled={isSending}
            className="chip"
            onClick={() => handleChipClick("Do you take Blue Shield?")}
          >
            Do you take Blue Shield?
          </button>
          <button
            disabled={isSending}
            className="chip"
            onClick={() => handleChipClick("My kid has a fever, can we come in tomorrow?")}
          >
            My kid has a fever, can we come in tomorrow?
          </button>
          <button
            disabled={isSending}
            className="chip"
            onClick={() => handleChipClick("I need to move my Thursday appointment")}
          >
            I need to move my Thursday appointment
          </button>
          <button
            disabled={isSending}
            className="chip safety-chip"
            onClick={() => handleChipClick("I'm having chest pain")}
          >
            I'm having chest pain
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="chat-input-wrapper">
        <input
          ref={inputRef}
          type="text"
          name="message"
          className="chat-input"
          placeholder="Type your message..."
          disabled={isSending}
          autoComplete="off"
        />
        <button type="submit" className="send-btn" disabled={isSending}>
          Send
        </button>
      </form>
    </section>
  );
}