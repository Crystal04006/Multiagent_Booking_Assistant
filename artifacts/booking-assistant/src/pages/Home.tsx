import { ThreadProvider, useThread } from "@/hooks/use-thread";
import { Sidebar } from "@/components/Sidebar";
import { ChatPanel } from "@/components/ChatPanel";
import { ContextRail } from "@/components/ContextRail";

function HomeContent() {
  const { 
    thread, 
    isLoading, 
    isSending, 
    sendMessage, 
    escalate, 
    confirmBookingStatus,
    startNewChat
  } = useThread();

  if (isLoading || !thread) {
    return (
      <div className="flex items-center justify-center min-h-screen text-gray-500">
        Loading...
      </div>
    );
  }

  return (
    <div className="app-grid">
      <Sidebar 
        onEscalate={escalate} 
        isEscalating={thread.escalationRequested} 
        onNewChat={startNewChat}
      />
      <ChatPanel 
        messages={thread.messages} 
        onSendMessage={sendMessage} 
        isSending={isSending} 
      />
      <ContextRail 
        bookingDetails={thread.bookingDetails} 
        toolLog={thread.toolLog} 
        activeBooking={thread.activeBooking}
        onConfirmBooking={confirmBookingStatus}
      />
    </div>
  );
}

export default function Home() {
  return (
    <ThreadProvider>
      <HomeContent />
    </ThreadProvider>
  );
}