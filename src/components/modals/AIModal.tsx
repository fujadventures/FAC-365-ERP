'use client';

import { useState, useRef, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';

interface Message { role: 'user' | 'assistant'; text: string; }

export function AIModal() {
  const { aiModalOpen, closeAIModal, employees, lpoData, pettyCashBalance, campaigns, fines, hrRequests, currentUser } = useERP();
  const [messages, setMessages] = useState<Message[]>([{
    role: 'assistant',
    text: "Marhaba! I'm your Fujairah Adventures Centre AI Assistant.\n\nI have live access to your department's ERP data. Ask me anything about budgets, KPIs, employees, permits, projects, or generate a report.",
  }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, loading]);

  if (!aiModalOpen) return null;

  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const deptEmployees = currentUser && !isSuperAdmin ? employees.filter(e => e.dept === currentUser.dept) : employees;
  const myDept = currentUser?.dept || 'all';

  const totalLpo = lpoData.reduce((s, l) => s + l.amount, 0);
  const pendingLpo = lpoData.filter(l => l.status === 'Manager Approval').length;
  const unpaidFines = fines.filter(f => f.status === 'Unpaid');

  const systemPrompt = `You are the AI Executive Assistant for Fujairah Adventures Centre, a government-affiliated adventure and ecotourism organisation in Fujairah, UAE. You have live access to ERP data restricted to the ${isSuperAdmin ? 'full system' : myDept + ' department'}.

Live ERP Summary${isSuperAdmin ? '' : ` (${myDept} only)`}:
- Employees: ${deptEmployees.length} total, ${deptEmployees.filter(e => e.status === 'Active').length} active
${isSuperAdmin ? `- Petty Cash: AED ${pettyCashBalance.toLocaleString()}
- LPOs: ${lpoData.length} total, ${pendingLpo} pending approval, total value AED ${totalLpo.toLocaleString()}
- Marketing Events: ${campaigns.length}
- Unpaid fines: ${unpaidFines.length}
- HR Requests: ${hrRequests.filter(r => r.status === 'Pending').length} pending` : ''}

Answer concisely, professionally, data-driven. Under 180 words. Only reference data from the ${isSuperAdmin ? 'full' : myDept} department. Respond in Arabic if asked in Arabic.`;

  async function send() {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    const newMessages: Message[] = [...messages, { role: 'user', text }];
    setMessages(newMessages);
    setLoading(true);
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 1000,
          system: systemPrompt,
          messages: newMessages.map(m => ({ role: m.role, content: m.text })),
        }),
      });
      const data = await res.json();
      const reply = data.content?.map((c: { text?: string }) => c.text || '').join('') || 'Unable to process. Please try again.';
      setMessages(prev => [...prev, { role: 'assistant', text: reply }]);
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', text: 'Connection error. Please check your network and try again.' }]);
    }
    setLoading(false);
  }

  return (
    <div className="modal-overlay-end" onClick={closeAIModal}>
      <div className="ai-window" onClick={e => e.stopPropagation()}>
        <div className="ai-header">
          <div>
            <div className="ai-title">🤖 Fujairah Adventures AI</div>
            <div className="ai-sub">Executive Assistant · Live ERP Access</div>
          </div>
          <button className="ai-close" onClick={closeAIModal}>✕</button>
        </div>
        <div className="ai-messages" ref={messagesRef}>
          {messages.map((m, i) => (
            <div key={i} className={`msg-wrap ${m.role}`}>
              <div className={`msg-bubble ${m.role}`} style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
            </div>
          ))}
          {loading && (
            <div className="typing">
              <div className="dot" />
              <div className="dot" />
              <div className="dot" />
            </div>
          )}
        </div>
        <div className="ai-input-row">
          <input
            className="ai-input"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
            placeholder="Ask about KPIs, budgets, employees..."
          />
          <button className="btn-primary" onClick={send} disabled={loading} style={{ padding: '10px 16px' }}>
            ➤
          </button>
        </div>
      </div>
    </div>
  );
}
