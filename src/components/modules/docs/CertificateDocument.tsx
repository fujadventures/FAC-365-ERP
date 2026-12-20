'use client';
import { PermitApplication, today } from './types';

function FieldRow({ top, label, arabic, value }: { top: number; label: string; arabic: string; value: string }) {
  return (
    <>
      <div style={{ position: 'absolute', left: 100, top, fontSize: 12, fontWeight: 600, color: '#2A2514' }}>{label}</div>
      <div style={{ position: 'absolute', right: 70, top, fontSize: 12, color: '#888', fontFamily: '"Traditional Arabic",serif', direction: 'rtl', textAlign: 'right' }}>{arabic}</div>
      <div style={{ position: 'absolute', left: 220, top: top - 2, width: 280, fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', padding: '2px 8px', borderBottom: '1px solid #C4C0B3', background: 'rgba(255,255,255,0.5)' }}>{value}</div>
    </>
  );
}

export default function CertificateDocument({ p }: { p: PermitApplication }) {
  return (
    <div className="cert-page" style={{
      width: 792, height: 612, position: 'relative', overflow: 'hidden',
      background: '#fefdf7', fontFamily: '"Times New Roman",serif', color: '#222',
    }}>
      <div style={{ position: 'absolute', left: 47, bottom: 10, width: 112, height: 112, border: '2px solid var(--fac-primary)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, opacity: 0.3 }}>🏔️</div>
      <div style={{ position: 'absolute', left: 77, bottom: 70, width: 97, height: 77, border: '2px solid var(--fac-accent)', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, opacity: 0.2 }}>🪪</div>
      <div style={{ position: 'absolute', top: 30, left: 50, width: 88, height: 37, fontSize: 28, textAlign: 'center' }}>🏔️</div>
      <div style={{ position: 'absolute', top: 30, right: 50, width: 86, height: 65, fontSize: 28, textAlign: 'center' }}>🪪</div>
      <div style={{ position: 'absolute', top: 55, left: 0, width: '100%', textAlign: 'center', fontSize: 24, fontWeight: 700, color: 'var(--fac-text)', fontFamily: '"Traditional Arabic",serif', letterSpacing: 3 }}>حيرـــــــــــصت</div>
      <div style={{ position: 'absolute', top: 90, left: 0, width: '100%', textAlign: 'center', fontSize: 28, fontWeight: 900, color: 'var(--fac-primary)', letterSpacing: 6, textTransform: 'uppercase' }}>{p.category === 'One Year' ? 'ANNUAL PERMIT' : 'ONE DAY PERMIT'}</div>
      <div style={{ position: 'absolute', top: 125, left: 0, width: '100%', textAlign: 'center', fontSize: 20, fontWeight: 700, color: 'var(--fac-text)', fontFamily: '"Traditional Arabic",serif', letterSpacing: 3 }}>يوــــــــــــــــنـس</div>

      <FieldRow top={190} label="Company" arabic=":ةكرـــــــــشلا" value={p.company} />
      <FieldRow top={218} label="License Number" arabic=":ةـــــــــــــــــصخرلا مــــقر" value={p.tradeLicense || '—'} />

      <div style={{ position: 'absolute', left: 70, right: 70, top: 260, fontSize: 12, lineHeight: 1.5, color: '#2A2514', textAlign: 'center' }}>
        Has met the operating standards for Safe delivery of adventure activities as defined by government of Fujairah, Fujairah Adventures.
      </div>

      <FieldRow top={310} label="Certificate Number" arabic=":ةداــــــــــــهشلا مــــقر" value={`CERT-${p.id}`} />
      <FieldRow top={338} label="Activities" arabic=":ةطـــــــــــــــــشنلأا" value={p.activities} />
      <FieldRow top={366} label="Date Issued" arabic=":رادـــــــــــــصلاا خـــــي رات" value={p.issuedDate || today()} />
      <FieldRow top={394} label="Expiry Date" arabic=":ءاهـــــــــــتنلاا خــــي رات" value={p.expiryDate} />

      <div style={{ position: 'absolute', left: 50, right: 50, bottom: 80, fontSize: 12, color: '#888', textAlign: 'center', fontFamily: '"Traditional Arabic",serif', direction: 'rtl', lineHeight: 1.5 }}>
        ةرــــيجفلا ةرامإ لخاد ةددــحملا تارماـــــغملا ةـــــطشنأ ةسراــــــممب هلماـــــحل حــــمسي امم ،دـــــــ حاو ماـــــع ةدمل ـــصــحلا حيرــــصتلا اذـــه
      </div>
      <div style={{ position: 'absolute', left: 50, right: 50, bottom: 50, fontSize: 12, color: '#888', textAlign: 'center', lineHeight: 1.6 }}>
        This permit is a one year permit that allows its holder to operate within the emirate of Fujairah.<br/>
        This permit is considered inactive in case of the expiry of the trade license or insurance until renewal.
      </div>
    </div>
  );
}
