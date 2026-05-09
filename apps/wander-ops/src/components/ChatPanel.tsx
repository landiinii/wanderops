import { useState, useRef, useEffect } from "react";
import { Send, Paperclip, X, MessageCircle, Loader2, Bot, Sparkles, Wrench } from "lucide-react";
import { supabase } from "@/lib/supabase";

/** Mirrors `PlanningToolTraceEntry` from api-server planning-chat responses. */
interface PlanningToolTraceEntry {
  label: string;
  toolName?: string;
  summary: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  files?: string[];
  /** Planning assistant only: tools Mastra ran for this reply */
  toolTrace?: PlanningToolTraceEntry[];
  timestamp: Date;
}

interface ChatPanelProps {
  title?: string;
  subtitle?: string;
  showFileUpload?: boolean;
  /** When set (advisor trip context), requests go to the planning assistant with itinerary edit tools. */
  planningTripId?: number;
  /** When set (guest / participant trip chat), concierge uses trip-scoped read-only DB tools. Ignored if `planningTripId` is set. */
  conciergeTripId?: number;
  /** Called after a successful planning assistant response (tools may have changed itinerary data). */
  onPlanningReply?: () => void;
  className?: string;
  placeholder?: string;
}

export function ChatPanel({
  title = "Your Concierge",
  subtitle,
  showFileUpload = false,
  planningTripId,
  conciergeTripId,
  onPlanningReply,
  className = "",
  placeholder = "How can your concierge assist you today?",
}: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isThinking]);

  const readFileAsText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });

  const readFileAsArrayBuffer = (file: File): Promise<ArrayBuffer> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });

  const readPdfAsText = async (file: File): Promise<string> => {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const data = await readFileAsArrayBuffer(file);
    const loadingTask = getDocument({
      data,
      // Keep parsing in-thread to avoid worker configuration overhead in chat.
      disableWorker: true,
    });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
      const page = await pdf.getPage(pageIndex);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .trim();
      if (pageText) pages.push(pageText);
    }

    return pages.join("\n\n");
  };

  const buildAttachmentContext = async (selectedFiles: File[]): Promise<string> => {
    if (selectedFiles.length === 0) return "";

    const blocks = await Promise.all(
      selectedFiles.map(async (file) => {
        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
        const text = isPdf ? await readPdfAsText(file) : await readFileAsText(file);
        const truncated = text.slice(0, 12_000);
        return `File: ${file.name}\n${truncated}${text.length > 12_000 ? "\n...[truncated]" : ""}`;
      }),
    );

    return `Attached file contents:\n\n${blocks.join("\n\n---\n\n")}`;
  };

  const handleSend = async () => {
    if (!input.trim() && files.length === 0) return;

    const promptText = input.trim();
    const fileNames = files.map((f) => f.name);
    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: promptText,
      files: fileNames,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setFiles([]);
    setIsThinking(true);

    if (textareaRef.current) {
      textareaRef.current.style.height = "36px";
    }

    try {
      const attachmentContext = await buildAttachmentContext(files);
      const fileContext = attachmentContext
        ? `\n\n${attachmentContext}`
        : fileNames.length > 0
          ? `\n\nAttached files: ${fileNames.join(", ")}`
          : "";

      const messagePayload = `${promptText}${fileContext}`.trim();
      const isPlanning = typeof planningTripId === "number" && planningTripId > 0;
      const useConciergeTrip =
        !isPlanning && typeof conciergeTripId === "number" && conciergeTripId > 0;

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (token) headers.authorization = `Bearer ${token}`;

      const response = await fetch(isPlanning ? "/api/ai/planning-chat" : "/api/ai/chat", {
        method: "POST",
        headers,
        body: JSON.stringify(
          isPlanning
            ? { tripId: planningTripId, message: messagePayload }
            : useConciergeTrip
              ? { tripId: conciergeTripId, message: messagePayload }
              : { message: messagePayload },
        ),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          body.error ||
            (isPlanning ? "Planning assistant request failed." : "Concierge service request failed."),
        );
      }

      const data = (await response.json()) as {
        reply?: string;
        toolTrace?: PlanningToolTraceEntry[];
      };
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.reply || "I could not generate a response.",
        toolTrace:
          (isPlanning || useConciergeTrip) &&
          Array.isArray(data.toolTrace) &&
          data.toolTrace.length > 0
            ? data.toolTrace
            : undefined,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (isPlanning) {
        onPlanningReply?.();
      }
    } catch (error) {
      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content:
          error instanceof Error
            ? `${planningTripId ? "Planning assistant" : "Concierge"} unavailable: ${error.message}`
            : `${planningTripId ? "Planning assistant" : "Concierge"} unavailable right now.`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = "36px";
    e.target.style.height = Math.min(e.target.scrollHeight, 100) + "px";
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div
      className={`flex flex-col border border-border bg-card overflow-hidden rounded-md ${className}`}
    >
      {/* Header */}
      <div className="border-b border-border px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="w-8 h-8 bg-primary/10 border border-primary/25 rounded-md flex items-center justify-center shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-primary" />
        </div>
        <div className="min-w-0">
          <div className="font-serif font-light text-sm text-foreground tracking-wide">
            {title}
          </div>
          {subtitle && (
            <div className="text-[10px] text-muted-foreground font-mono truncate">
              {subtitle}
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-auto p-4 space-y-3 min-h-0">
        {messages.length === 0 && !isThinking && (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center py-8">
            <div className="w-12 h-12 bg-primary/8 border border-primary/15 rounded-full flex items-center justify-center">
              <MessageCircle className="w-5 h-5 text-primary/50" />
            </div>
            <div>
              <p className="text-foreground/60 font-serif font-light text-sm mb-1">
                White Glove Service
              </p>
              <p className="text-muted-foreground text-xs font-sans max-w-[180px] leading-relaxed">
                {placeholder}
              </p>
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {msg.role === "assistant" && (
              <div className="w-6 h-6 bg-primary/10 border border-primary/25 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-3 h-3 text-primary" />
              </div>
            )}
            <div
              className={`max-w-[88%] rounded-md px-3 py-2 text-xs font-sans leading-relaxed ${
                msg.role === "user"
                  ? "bg-primary/10 text-primary border border-primary/20 rounded-br-sm"
                  : "bg-muted/50 text-foreground border border-border rounded-bl-sm"
              }`}
            >
              {msg.content}
              {msg.toolTrace && msg.toolTrace.length > 0 && (
                <details className="mt-2 pt-2 border-t border-border/55">
                  <summary className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <Wrench className="w-3 h-3 shrink-0 opacity-70" />
                    <span>
                      Tools used ({msg.toolTrace.length})
                    </span>
                  </summary>
                  <ul className="mt-1.5 space-y-1.5 pl-1">
                    {msg.toolTrace.map((t, i) => (
                      <li key={i} className="text-[10px] font-mono leading-snug">
                        <div className="text-foreground/85">{t.label}</div>
                        {t.summary ? (
                          <div className="text-muted-foreground pl-2 border-l border-border/60 mt-0.5">
                            {t.summary}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {msg.files && msg.files.length > 0 && (
                <div className="mt-2 pt-2 border-t border-border/50 space-y-1">
                  {msg.files.map((f) => (
                    <div
                      key={f}
                      className="text-[10px] text-muted-foreground flex items-center gap-1"
                    >
                      <Paperclip className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{f}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {isThinking && (
          <div className="flex gap-2 justify-start">
            <div className="w-6 h-6 bg-primary/10 border border-primary/25 rounded-md flex items-center justify-center shrink-0">
              <Bot className="w-3 h-3 text-primary" />
            </div>
            <div className="bg-muted/50 border border-border rounded-md rounded-bl-sm px-3 py-2 flex items-center gap-2">
              <Loader2 className="w-3 h-3 text-primary animate-spin" />
              <span className="text-[10px] text-muted-foreground font-mono">
                processing...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Attached files preview */}
      {files.length > 0 && (
        <div className="px-3 py-2 border-t border-border flex flex-wrap gap-1.5 shrink-0">
          {files.map((f, i) => (
            <span
              key={i}
              className="flex items-center gap-1 bg-muted/50 border border-border text-[10px] font-mono text-muted-foreground px-2 py-1 rounded-md max-w-[140px]"
            >
              <Paperclip className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{f.name}</span>
              <button
                onClick={() => removeFile(i)}
                className="hover:text-destructive transition-colors ml-0.5 shrink-0"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Input area */}
      <div className="p-3 border-t border-border flex gap-2 items-end shrink-0">
        {showFileUpload && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) =>
                setFiles((prev) => [
                  ...prev,
                  ...Array.from(e.target.files || []),
                ])
              }
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              title="Attach files"
              className="p-2 border border-border rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors shrink-0"
            >
              <Paperclip className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          placeholder="Send a message..."
          rows={1}
          className="flex-1 bg-input border border-border rounded-md px-3 py-2 text-xs font-sans text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 resize-none overflow-hidden"
          style={{ minHeight: "36px" }}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() && files.length === 0}
          className="p-2 bg-primary text-primary-foreground rounded-md hover:opacity-90 transition-opacity disabled:opacity-30 shrink-0 shadow-glow-primary-sm"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
