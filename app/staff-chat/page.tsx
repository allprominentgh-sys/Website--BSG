"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Peer = { type: "admin" | "staff"; id: string; name: string; role: string };
type ChatMessage = { id: string; sender_type: string; sender_id: string; message: string; created_at: string; read_at: string | null };
type Conversation = { id: string; peer: Peer | null; lastMessage: ChatMessage | null; unread: number; updated_at: string };

export default function StaffChatPage() {
  const [identity, setIdentity] = useState<{type:string;id:string;name:string}|null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<Peer | null>(null);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadDirectory = useCallback(async () => {
    try {
      const response = await fetch("/api/staff-chat", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to load staff chat.");
      setIdentity(data.identity);
      setPeers(data.peers ?? []);
      setConversations(data.conversations ?? []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load staff chat.");
    } finally { setLoading(false); }
  }, []);

  const loadMessages = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const response = await fetch("/api/staff-chat?conversation_id=" + encodeURIComponent(id), { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to load messages.");
      setMessages(data.messages ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load messages."); }
  }, []);

  useEffect(() => { void loadDirectory(); }, [loadDirectory]);
  useEffect(() => {
    if (!conversationId) return;
    void loadMessages(conversationId);
    const timer = window.setInterval(() => { void loadMessages(conversationId); void loadDirectory(); }, 5000);
    return () => window.clearInterval(timer);
  }, [conversationId, loadMessages, loadDirectory]);

  const activeConversation = useMemo(() => conversations.find((c) => c.id === conversationId), [conversations, conversationId]);

  function openPeer(peer: Peer) {
    setSelectedPeer(peer);
    const existing = conversations.find((c) => c.peer?.type === peer.type && c.peer?.id === peer.id);
    setConversationId(existing?.id ?? "");
    setMessages([]);
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPeer || !draft.trim() || sending) return;
    setSending(true); setError("");
    try {
      const response = await fetch("/api/staff-chat", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peer_type: selectedPeer.type, peer_id: selectedPeer.id, message: draft.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Message could not be sent.");
      setDraft("");
      setConversationId(data.conversation_id);
      setMessages((current) => [...current, data.message]);
      await loadDirectory();
    } catch (e) { setError(e instanceof Error ? e.message : "Message could not be sent."); }
    finally { setSending(false); }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
          <div><p className="text-sm font-bold text-blue-700">BESTSALESGH · INTERNAL</p><h1 className="mt-1 text-2xl font-black">Private Staff Chat</h1><p className="text-sm text-slate-500">{identity ? "Signed in as " + identity.name : "Administrator and staff messaging"}</p></div>
          <Link href="/admin" className="rounded-xl border border-slate-300 px-4 py-2 font-bold">Admin dashboard</Link>
        </div>
      </header>
      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-6 sm:px-6 lg:grid-cols-[320px_1fr]">
        <aside className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b p-4"><h2 className="font-black">People</h2><p className="text-xs text-slate-500">Choose one person for a private conversation.</p></div>
          {loading ? <p className="p-4 text-sm text-slate-500">Loading staff…</p> : peers.length === 0 ? <p className="p-4 text-sm text-slate-500">No active recipients found.</p> : <div className="max-h-[65vh] divide-y overflow-y-auto">
            {peers.map((peer) => {
              const chat = conversations.find((c) => c.peer?.type === peer.type && c.peer?.id === peer.id);
              const selected = selectedPeer?.type === peer.type && selectedPeer?.id === peer.id;
              return <button key={peer.type + peer.id} onClick={() => openPeer(peer)} className={"w-full p-4 text-left hover:bg-slate-50 " + (selected ? "bg-blue-50" : "")}>
                <div className="flex items-center justify-between gap-2"><span className="font-bold">{peer.name}</span>{chat?.unread ? <span className="rounded-full bg-blue-700 px-2 py-0.5 text-xs font-bold text-white">{chat.unread}</span> : null}</div>
                <p className="mt-1 text-xs text-slate-500">{peer.role}</p>
                {chat?.lastMessage ? <p className="mt-2 truncate text-xs text-slate-500">{chat.lastMessage.message}</p> : <p className="mt-2 text-xs text-blue-700">Start private chat</p>}
              </button>;
            })}
          </div>}
        </aside>
        <section className="flex min-h-[65vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b p-4"><h2 className="font-black">{selectedPeer ? selectedPeer.name : "Your conversations"}</h2><p className="text-xs text-slate-500">{selectedPeer ? selectedPeer.role + " · Private one-to-one chat" : "Select a person to begin."}</p></div>
          {error && <div role="alert" className="m-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
            {!selectedPeer ? <p className="py-16 text-center text-sm text-slate-500">Select a person from the list to chat privately.</p> : messages.length === 0 ? <p className="py-16 text-center text-sm text-slate-500">No messages yet. Send the first message.</p> : messages.map((item) => {
              const mine = item.sender_type === identity?.type && item.sender_id === identity?.id;
              return <div key={item.id} className={"flex " + (mine ? "justify-end" : "justify-start")}><div className={"max-w-[85%] rounded-2xl px-4 py-3 shadow-sm " + (mine ? "bg-blue-700 text-white" : "border bg-white text-slate-900")}><p className="whitespace-pre-wrap break-words text-sm">{item.message}</p><p className={"mt-2 text-right text-[10px] " + (mine ? "text-blue-100" : "text-slate-400")}>{new Date(item.created_at).toLocaleString("en-GH")}</p></div></div>;
            })}
          </div>
          {selectedPeer && <form onSubmit={sendMessage} className="flex gap-2 border-t bg-white p-3"><input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={5000} placeholder={"Message " + selectedPeer.name + "…"} className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-blue-600" /><button disabled={sending || !draft.trim()} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{sending ? "Sending…" : "Send"}</button></form>}
        </section>
      </section>
    </main>
  );
}
