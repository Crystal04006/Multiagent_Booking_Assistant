import { createContext, useContext, useEffect, useState, ReactNode, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { 
  useCreateThread, 
  useGetThread, 
  useSendMessage, 
  useEscalateThread,
  useConfirmBooking,
  getGetThreadQueryKey
} from '@workspace/api-client-react';
import type { ThreadState } from '@workspace/api-client-react/src/generated/api.schemas';

interface ThreadContextType {
  thread: ThreadState | null;
  isLoading: boolean;
  isSending: boolean;
  sendMessage: (text: string) => Promise<void>;
  escalate: () => Promise<void>;
  confirmBookingStatus: (bookingId: number, confirmed: boolean) => Promise<void>;
  startNewChat: () => void;
}

const ThreadContext = createContext<ThreadContextType | null>(null);

const THREAD_STORAGE_KEY = 'clinic_thread_id';

export function ThreadProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [threadId, setThreadId] = useState<string | null>(
    () => localStorage.getItem(THREAD_STORAGE_KEY)
  );

  const createThreadMutation = useCreateThread();
  
  // Use getGetThreadQueryKey to explicitly construct the key 
  // so we conform to Orval's requirements.
  const threadQuery = useGetThread(threadId!, { 
    query: { 
      enabled: !!threadId,
      queryKey: threadId ? getGetThreadQueryKey(threadId) : ['thread', 'null']
    } 
  });

  // Create thread on initial load if none exists
  const hasInitialized = useRef(false);
  useEffect(() => {
    if (!threadId && !hasInitialized.current) {
      hasInitialized.current = true;
      createThreadMutation.mutate(undefined, {
        onSuccess: (newThread) => {
          localStorage.setItem(THREAD_STORAGE_KEY, newThread.id);
          setThreadId(newThread.id);
          // Pre-populate the cache with the response
          queryClient.setQueryData(getGetThreadQueryKey(newThread.id), newThread);
        }
      });
    }
  }, [threadId, createThreadMutation, queryClient]);

  // Starts a brand new conversation: drops the old thread reference so the
  // effect above creates a fresh thread, clearing chat history from view.
  const startNewChat = () => {
    if (threadId) {
      queryClient.removeQueries({ queryKey: getGetThreadQueryKey(threadId) });
    }
    localStorage.removeItem(THREAD_STORAGE_KEY);
    createThreadMutation.reset();
    hasInitialized.current = false;
    setThreadId(null);
  };

  const sendMessageMutation = useSendMessage();
  const escalateMutation = useEscalateThread();
  const confirmBookingMutation = useConfirmBooking();

  const handleSendMessage = async (text: string) => {
    if (!threadId) return;
    return new Promise<void>((resolve, reject) => {
      sendMessageMutation.mutate({ id: threadId, data: { text } }, {
        onSuccess: (updatedThread) => {
          queryClient.setQueryData(getGetThreadQueryKey(threadId), updatedThread);
          resolve();
        },
        onError: reject
      });
    });
  };

  const handleEscalate = async () => {
    if (!threadId) return;
    return new Promise<void>((resolve, reject) => {
      escalateMutation.mutate({ id: threadId }, {
        onSuccess: (updatedThread) => {
          queryClient.setQueryData(getGetThreadQueryKey(threadId), updatedThread);
          resolve();
        },
        onError: reject
      });
    });
  };

  const handleConfirmBooking = async (bookingId: number, confirmed: boolean) => {
    if (!threadId) return;
    return new Promise<void>((resolve, reject) => {
      confirmBookingMutation.mutate({ id: bookingId, data: { confirmed } }, {
        onSuccess: () => {
          // Invalidate to refetch the full thread and get the updated activeBooking
          queryClient.invalidateQueries({ queryKey: getGetThreadQueryKey(threadId) });
          resolve();
        },
        onError: reject
      });
    });
  };

  return (
    <ThreadContext.Provider value={{
      thread: threadQuery.data || createThreadMutation.data || null,
      isLoading: !threadId || threadQuery.isLoading || createThreadMutation.isPending,
      isSending: sendMessageMutation.isPending,
      sendMessage: handleSendMessage,
      escalate: handleEscalate,
      confirmBookingStatus: handleConfirmBooking,
      startNewChat
    }}>
      {children}
    </ThreadContext.Provider>
  );
}

export function useThread() {
  const context = useContext(ThreadContext);
  if (!context) throw new Error('useThread must be used within a ThreadProvider');
  return context;
}