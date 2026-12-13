'use client';
import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';

export default function WorkflowPaymentForm({onClose,onSave}:{onClose:()=>void;onSave:(data:{paymentDate:string;paymentMethod:string;bankAccountId:string;paymentRef:string;paymentVoucher:string})=>void}){
  const [form,setForm]=useState({paymentDate:new Date().toISOString().slice(0,10),paymentMethod:'Bank Transfer',bankAccountId:'',paymentRef:'',paymentVoucher:''});
  const [banks,setBanks]=useState<{id:string;name:string;isActive:number;glAccountId:string}[]>([]),[error,setError]=useState('');
  useEffect(()=>{apiJson<typeof banks>('/api/bank/accounts').then(setBanks).catch(e=>setError(e.message));},[]);
  return <div className="modal-overlay" onClick={onClose}><div className="form-window finance-entry-form" role="dialog" aria-label="Record supplier payment" onClick={e=>e.stopPropagation()}>
    <div className="form-head"><div className="form-title">Record Supplier Payment</div><button type="button" className="form-close" onClick={onClose} aria-label="Close payment form">×</button></div>
    <form className="form-body" onSubmit={e=>{e.preventDefault();onSave(form);}}>
      <p className="fin-sub">Records an externally made payment and allocates it to the linked supplier bill. This does not send money through a bank.</p>
      <div className="form-row"><label className="form-group">Payment date<input required type="date" className="form-input" value={form.paymentDate} onChange={e=>setForm({...form,paymentDate:e.target.value})}/></label>
        <label className="form-group">Method<select className="form-select" value={form.paymentMethod} onChange={e=>setForm({...form,paymentMethod:e.target.value})}><option>Bank Transfer</option><option>Cheque</option><option>Cash</option></select></label></div>
      {form.paymentMethod!=='Cash'&&<label className="form-group">Paying bank account<select required className="form-select" value={form.bankAccountId} onChange={e=>setForm({...form,bankAccountId:e.target.value})}><option value="">Select bank account</option>{banks.filter(b=>Number(b.isActive)===1&&b.glAccountId).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      <div className="form-row"><label className="form-group">Payment voucher<input required className="form-input" value={form.paymentVoucher} onChange={e=>setForm({...form,paymentVoucher:e.target.value})}/></label>
        <label className="form-group">Transaction reference<input required className="form-input" value={form.paymentRef} onChange={e=>setForm({...form,paymentRef:e.target.value})}/></label></div>
      {error&&<p role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Record Payment</button></div>
    </form>
  </div></div>;
}
