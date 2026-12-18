"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/supabase-browser";

type Message = {
  id: number;
  sender_id: string;
  receiver_id: string;
  listing_id: number | null;
  message: string;
  created_at: string;
};

type Filter = "All" | "Unanswered";
type Conversation = {
  key: string;
  otherUser: string;
  listingId: number | null;
  latest: Message;
  items: Message[];
  unanswered: boolean;
};

function shortId(id: string) {
  return id.length > 14 ? `${id.slice(0, 8)}…` : id;
}

function ChatContent() {
  const searchParams = useSearchParams();
  const supabase = useMemo(() => supabaseBrowser(), []);
  const listingParam = searchParams.get("listing");
  const sellerParam = searchParams.get("seller");
  const titleParam = searchParams.get("title") || "";
  const price = searchParams.get("price") || "";
  const listingId = listingParam && /^\d+$/.test(listingParam) ? Number(listingParam) : null;

  const [userId, setUserId] = useState("");
  const [listingTitle, setListingTitle] = useState(titleParam || "Marketplace listing");
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeFilter, setActiveFilter] = useState<Filter>("All");
  const [selectedUser, setSelectedUser] = useState(sellerParam || "");
  const [selectedListingId, setSelectedListingId] = useState<number | null>(listingId);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [mobileChatOpen, setMobileChatOpen] = useState(Boolean(sellerParam || listingId !== null));
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMessages = useCallback(async (currentUser: string) => {
    const { data, error: fetchError } = await supabase
      .from("messages")
      .select("id,sender_id,receiver_id,listing_id,message,created_at")
      .or(`sender_id.eq.${currentUser},receiver_id.eq.${currentUser}`)
      .order("created_at", { ascending: true });

    if (fetchError) {
      setError("Unable to load messages. Please check your message-table permissions.");
      console.error("Message loading error:", fetchError.message);
      return;
    }
    setMessages((data || []) as Message[]);
    setError("");
  }, [supabase]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      setLoading(true);
      setError("");
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !authData.user) {
        setError("Please sign in to view or send messages.");
        setLoading(false);
        return;
      }

      const currentUser = authData.user.id;
      setUserId(currentUser);

      if (listingId !== null) {
        const { data: listing, error: listingError } = await supabase
          .from("listings")
          .select("id,title,price,seller_id")
          .eq("id", listingId)
          .maybeSingle();
        if (!active) return;
        if (listingError || !listing) {
          setError("Unable to load this buyer or seller.");
        } else {
          setListingTitle(listing.title || "Marketplace listing");
          if (listing.seller_id && listing.seller_id !== currentUser) {
            setSelectedUser(listing.seller_id);
            setSelectedListingId(listingId);
            setMobileChatOpen(true);
          } else if (listing.seller_id === currentUser) {
            setError("This is your own listing. Choose a buyer conversation.");
            setSelectedUser("");
            setMobileChatOpen(false);
          }
        }
      } else if (sellerParam && sellerParam !== currentUser) {
        setSelectedUser(sellerParam);
      }

      await loadMessages(currentUser);
      if (active) setLoading(false);
    }
    void initialize();
    return () => { active = false; };
  }, [supabase, listingId, sellerParam, loadMessages]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`buyer-seller-messages-${userId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "messages",
      }, () => { void loadMessages(userId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, userId, loadMessages]);

  const conversations = useMemo<Conversation[]>(() => {
    const groups = new Map<string, Message[]>();
    for (const message of messages) {
      const otherUser = message.sender_id === userId ? message.receiver_id : message.sender_id;
      const group = groups.get(otherUser) || [];
      group.push(message);
      groups.set(otherUser, group);
    }

    return Array.from(groups.entries()).map(([otherUser, items]) => {
      const latest = items[items.length - 1];
      return {
        key: otherUser,
        otherUser,
        listingId: latest.listing_id,
        latest,
        items,
        unanswered: latest.sender_id !== userId,
      };
    }).sort((a, b) => new Date(b.latest.created_at).getTime() - new Date(a.latest.created_at).getTime());
  }, [messages, userId]);

  const visibleConversations = useMemo(() => {
    const filtered = activeFilter === "Unanswered"
      ? conversations.filter((conversation) => conversation.unanswered)
      : conversations;
    const term = search.trim().toLowerCase();
    if (!term) return filtered;
    return filtered.filter((conversation) =>
      conversation.otherUser.toLowerCase().includes(term) ||
      conversation.latest.message.toLowerCase().includes(term)
    );
  }, [activeFilter, conversations, search]);

  const selectedConversation = conversations.find((conversation) => conversation.otherUser === selectedUser);
  const conversationMessages = selectedConversation?.items || [];

  useEffect(() => {
    if (!selectedConversation?.listingId) return;
    let active = true;
    void supabase.from("listings").select("title").eq("id", selectedConversation.listingId).maybeSingle()
      .then(({ data }) => {
        if (active && data?.title) setListingTitle(data.title);
      });
    return () => { active = false; };
  }, [supabase, selectedConversation?.listingId]);

  async function sendMessage() {
    const text = draft.trim();
    if (!text || !userId || sending) return;
    if (!selectedUser || selectedUser === userId) {
      setError("Open a valid buyer or seller conversation first.");
      return;
    }
    if (listingParam && listingId === null) {
      setError("The listing ID is invalid.");
      return;
    }

    setSending(true);
    setError("");
    setNotice("");
    const payload: {
      sender_id: string;
      receiver_id: string;
      message: string;
      listing_id?: number;
    } = { sender_id: userId, receiver_id: selectedUser, message: text };
    if (selectedListingId !== null) payload.listing_id = selectedListingId;

    const { error: sendError } = await supabase.from("messages").insert(payload);
    if (sendError) {
      console.error("Message send error:", sendError.message);
      setError("Message could not be sent. Please check your Supabase message insert policy.");
    } else {
      setDraft("");
      setNotice("Message sent.");
      await loadMessages(userId);
    }
    setSending(false);
  }

  return (
    <main className="min-h-screen bg-slate-50 p-3 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-7xl">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-blue-700">BEST SALES GHANA</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Marketplace Messages</h1>
            <p className="mt-1 text-sm text-slate-500">Buyers and sellers can manage every marketplace conversation in one inbox.</p>
          </div>
          <Link href={listingId ? `/listings/${listingId}` : "/listings"}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-blue-700 shadow-sm">
            ← Back
          </Link>
        </header>

        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div role="status" className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">{notice}</div>}

        <section className="grid min-h-[680px] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[350px_minmax(0,1fr)]">
          <aside className={`min-w-0 border-slate-200 lg:border-r ${mobileChatOpen ? "hidden lg:block" : "block"}`}>
            <div className="border-b border-slate-100 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold">Your conversations</h2>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">{conversations.length}</span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{conversations.length} contacts · one inbox</p>
              <div className="relative mt-4">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">⌕</span>
                <input value={search} onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search conversations..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100" />
              </div>
              <div className="mt-4 flex gap-2">
                {(["All", "Unanswered"] as Filter[]).map((filter) => (
                  <button key={filter} type="button" onClick={() => setActiveFilter(filter)}
                    className={`rounded-full px-4 py-2 text-sm font-bold transition ${activeFilter === filter ? "bg-blue-700 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[620px] overflow-y-auto p-2">
              {loading ? <p className="p-4 text-sm text-slate-500">Loading conversations...</p>
                : visibleConversations.length === 0 ? (
                  <div className="px-5 py-12 text-center">
                    <div className="text-4xl">💬</div>
                    <p className="mt-3 font-bold text-slate-800">No conversations found</p>
                    <p className="mt-1 text-sm text-slate-500">Open a listing to contact a seller, or reply to a buyer who contacted you.</p>
                  </div>
                ) : visibleConversations.map((conversation) => (
                  <button key={conversation.key} type="button"
                    onClick={() => {
                      setSelectedUser(conversation.otherUser);
                      setSelectedListingId(conversation.listingId);
                      setError("");
                      setNotice("");
                      setMobileChatOpen(true);
                    }}
                    className={`mb-1 flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${selectedUser === conversation.otherUser ? "bg-blue-50 ring-1 ring-blue-100" : "hover:bg-slate-50"}`}>
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-100 to-slate-100 text-lg font-black text-blue-800">
                      {conversation.otherUser.slice(0, 1).toUpperCase()}
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-extrabold">{shortId(conversation.otherUser)}</p>
                        <time className="shrink-0 text-[11px] text-slate-400">{new Date(conversation.latest.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-500">{conversation.latest.message}</p>
                    </div>
                    {conversation.unanswered && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-blue-600" aria-label="Unanswered message" />}
                  </button>
                ))}
              )}
            </div>
          </aside>

          <section className={`min-w-0 flex-col ${mobileChatOpen ? "flex" : "hidden lg:flex"}`}>
            <div className="flex items-center gap-3 border-b border-slate-100 p-4 sm:p-5">
              <button type="button" onClick={() => setMobileChatOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-blue-700 lg:hidden">← Inbox</button>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 text-lg font-black text-blue-800">
                {selectedUser ? selectedUser.slice(0, 1).toUpperCase() : "👤"}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-extrabold">{selectedUser ? shortId(selectedUser) : "Select a conversation"}</h2>
                <p className="mt-0.5 truncate text-xs text-slate-500">{selectedUser ? listingTitle : "Choose a person from your inbox"}</p>
              </div>
              {selectedUser && <span className="hidden rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 sm:inline-flex">Buyer & seller chat</span>}
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50/80 p-4 sm:p-6">
              {!selectedUser ? (
                <div className="mx-auto mt-16 max-w-sm text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 text-3xl">💬</div>
                  <h3 className="mt-4 text-lg font-extrabold">Your marketplace messages, all together</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">Select a buyer or seller from your conversation list to view the full chat here.</p>
                </div>
              ) : conversationMessages.length === 0 ? (
                <div className="mx-auto mt-16 max-w-sm text-center">
                  <div className="text-4xl">💬</div>
                  <h3 className="mt-3 font-bold">Start the conversation</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">Ask about availability, condition, price, or delivery. Your message is sent directly to the other buyer or seller.</p>
                </div>
              ) : (
                <>
                  <div className="mx-auto w-fit rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-slate-500 shadow-sm">Conversation history</div>
                  {conversationMessages.map((message) => {
                    const ownMessage = message.sender_id === userId;
                    return (
                      <div key={message.id} className={`flex ${ownMessage ? "justify-end" : "justify-start"}`}>
                        <div className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[75%] ${ownMessage ? "rounded-br-md bg-blue-700 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-800"}`}>
                          <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.message}</p>
                          <p className={`mt-2 text-[10px] ${ownMessage ? "text-blue-100" : "text-slate-400"}`}>{new Date(message.created_at).toLocaleString()}</p>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            <form className="border-t border-slate-100 bg-white p-3 sm:p-4"
              onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
              <label htmlFor="message-draft" className="sr-only">Your message</label>
              <div className="flex items-end gap-2">
                <textarea id="message-draft" value={draft} onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }}
                  placeholder={selectedUser ? "Type a message..." : "Select a conversation first"} rows={2} maxLength={5000}
                  disabled={!userId || sending || !selectedUser}
                  className="min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:opacity-60" />
                <button type="submit" aria-label="Send message" disabled={!draft.trim() || !userId || sending || !selectedUser}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xl font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40">
                  {sending ? "…" : "➤"}
                </button>
              </div>
              <p className="mt-2 px-1 text-[11px] text-slate-400">Never share passwords or verification codes.</p>
            </form>
          </section>
        </section>
      </div>
    </main>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-50 p-6"><p className="text-slate-600">Loading chat...</p></main>}>
      <ChatContent />
    </Suspense>
  );
}
