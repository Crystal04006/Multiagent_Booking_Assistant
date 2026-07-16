import { ReactNode } from "react";

export function Sidebar({
  onEscalate,
  isEscalating,
  onNewChat
}: {
  onEscalate: () => void;
  isEscalating: boolean;
  onNewChat: () => void;
}) {
  return (
    <aside className="sidebar fade-rise">
      <div className="brand">
        <div className="mark"></div>
        <div>
          <div className="name">Family Health Clinic</div>
          <div className="sub">Booking Assistant</div>
        </div>
      </div>

      <button
        className="side-btn side-btn-primary"
        onClick={() => {
          if (window.confirm("Start a new chat? This will clear your current conversation.")) {
            onNewChat();
          }
        }}
      >
        <span className="dot"></span> New chat
      </button>

      <button 
        className="side-btn" 
        onClick={onEscalate}
        disabled={isEscalating}
      >
        <span className="dot"></span> Talk to a person
      </button>

      <div className="webhook-card">
        <span className="label">Live payload</span>
        Watch the confirmed booking land as JSON on
        <br />
        <a href="#" onClick={(e) => e.preventDefault()}>
          webhook.site/&hellip;af31
        </a>
      </div>

      <div className="side-foot">
        Session saved &middot; you can close this tab and pick the conversation back up later.
      </div>
    </aside>
  );
}