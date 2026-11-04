/**
 * FAC MASTER REPORT TEMPLATE — React Component
 * Fujairah Adventures Centre — A4 report / letter / approval / budget /
 * purchase request / inventory / employee / system (FAC 360 ERP) template.
 *
 * USAGE:
 *   <FACReportTemplate
 *     documentType="Purchase Request"
 *     referenceNo="FAC/FIN/2026/014"
 *     dateIssued="15 July 2026"
 *     department="Finance"
 *     generatedBy="John Doe"
 *     classification="Internal"
 *     documentTitle="Q3 Equipment Purchase Request"
 *     documentSubtitle="Trail operations gear replenishment"
 *     purposeText="This request covers replacement of worn safety equipment..."
 *     items={[
 *       { description: "Climbing harnesses", code: "AST-041", qty: "12", amount: "3,600" },
 *       { description: "Rope sets", code: "AST-042", qty: "6", amount: "2,100" },
 *     ]}
 *     totalAmount="5,700"
 *     notes="All items must be delivered before 30 Sep 2026."
 *     calloutText="Requires Finance Manager approval before purchase order is issued."
 *     pageNumber={1}
 *     pageCount={1}
 *     generatedTimestamp="15 Jul 2026, 10:42"
 *     logoSrc="/assets/fac-logo.png"
 *   />
 *
 * NOTES:
 *  - Colors follow FAC brand: burnt orange #A85622, teal #005172, sand #DAD7CB.
 *  - Omit/empty the `items` array to hide the line-item table (for letters/approvals).
 *  - Includes @page A4 print rules for browser print-to-PDF.
 *  - Styles are scoped in a <style> tag under .fac-report-root — no CSS build step needed.
 */

const styles = `
.fac-report-root {
  --fac-orange: #A85622;
  --fac-teal: #005172;
  --fac-platinum: #DAD7CB;
  --fac-platinum-light: #F1EFE7;
  --fac-ink: #2B2B2B;
  --fac-grey: #6E6E6E;
  --fac-font: "Calibri", "Segoe UI", Arial, sans-serif;
  font-family: var(--fac-font);
  color: var(--fac-ink);
  background: #fff;
}
.fac-report-root * { box-sizing: border-box; }
@media print {
  .fac-report-root .fac-page { box-shadow: none; margin: 0; }
  .fac-report-root .fac-no-print { display: none !important; }
  @page { size: A4; margin: 20mm 15mm 18mm 15mm; }
}
.fac-report-root .fac-page {
  width: 210mm; min-height: 297mm; margin: 20px auto; background: #fff;
  box-shadow: 0 0 12px rgba(0,0,0,0.15); padding: 20mm 15mm 18mm 15mm; position: relative;
}
.fac-report-root .fac-header {
  display: flex; justify-content: space-between; align-items: center;
  padding-bottom: 10px; border-bottom: 3px solid var(--fac-orange);
}
.fac-report-root .fac-logo img { height: 42px; display: block; }
.fac-report-root .fac-org { text-align: right; }
.fac-report-root .fac-org .fac-name-en { font-size: 14px; font-weight: 700; color: var(--fac-teal); letter-spacing: 0.3px; text-transform: uppercase; }
.fac-report-root .fac-org .fac-name-ar { font-size: 11px; color: var(--fac-grey); margin-top: 2px; }
.fac-report-root .fac-title-row {
  display: flex; justify-content: space-between; align-items: baseline;
  margin-top: 22px; padding-bottom: 10px;
  border-bottom: 2.5px solid var(--fac-orange);
}
.fac-report-root .fac-title-row h1 { font-size: 22px; color: var(--fac-teal); margin: 0; font-weight: 700; }
.fac-report-root .fac-title-row .fac-title-date { font-size: 11px; color: var(--fac-grey); white-space: nowrap; }
.fac-report-root .fac-meta-block { margin-top: 18px; margin-bottom: 22px; }
.fac-report-root .fac-meta-block table { width: 100%; border-collapse: collapse; }
.fac-report-root .fac-meta-block td { padding: 4px 0; font-size: 11.5px; border: none; vertical-align: top; }
.fac-report-root .fac-meta-block td.fac-meta-label { width: 120px; color: var(--fac-grey); font-weight: 700; padding-right: 10px; }
.fac-report-root .fac-meta-block td.fac-meta-val { color: var(--fac-ink); }
.fac-report-root .fac-content-divider { border: none; border-top: 1.5px solid var(--fac-platinum); margin: 18px 0; }
.fac-report-root .fac-section { font-size: 14px; color: var(--fac-teal); margin: 18px 0 8px 0; font-weight: 700; }
.fac-report-root p.fac-body-text { font-size: 12px; line-height: 1.55; margin: 0 0 12px 0; }
.fac-report-root table.fac-data-table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 16px; }
.fac-report-root table.fac-data-table th { background: var(--fac-teal); color: #fff; text-align: left; padding: 8px 10px; font-size: 10.5px; text-transform: uppercase; }
.fac-report-root table.fac-data-table td { padding: 7px 10px; border-bottom: 1px solid var(--fac-platinum); }
.fac-report-root table.fac-data-table tr.fac-alt td { background: var(--fac-platinum-light); }
.fac-report-root table.fac-data-table td.fac-num { text-align: right; font-variant-numeric: tabular-nums; }
.fac-report-root table.fac-data-table tr.fac-total td { font-weight: 700; border-top: 1.5px solid var(--fac-teal); border-bottom: none; }
.fac-report-root table.fac-data-table tr.fac-total td:first-child { color: var(--fac-teal); }
.fac-report-root table.fac-data-table tr.fac-total td.fac-num { color: var(--fac-orange); }
.fac-report-root .fac-callout { background: var(--fac-platinum-light); border-left: 4px solid var(--fac-teal); padding: 10px 12px; font-size: 11.5px; margin: 10px 0 20px 0; }
.fac-report-root .fac-callout b { color: var(--fac-teal); }
.fac-report-root .fac-notes-section { margin-top: 24px; }
.fac-report-root .fac-notes-section hr { border: none; border-top: 1.5px solid var(--fac-platinum); margin: 0 0 10px 0; }
.fac-report-root .fac-notes-section .fac-notes-content { font-size: 11px; color: var(--fac-grey); min-height: 32px; }
.fac-report-root .fac-signoff-section { margin-top: 32px; margin-bottom: 40px; }
.fac-report-root .fac-signoff-section hr { border: none; border-top: 1.5px solid var(--fac-platinum); margin: 0 0 14px 0; }
.fac-report-root .fac-signoff-row { display: flex; justify-content: space-between; gap: 20px; }
.fac-report-root .fac-signoff-item { flex: 1; }
.fac-report-root .fac-signoff-item .fac-so-label { font-size: 11px; font-weight: 700; color: var(--fac-teal); text-transform: uppercase; margin-bottom: 22px; }
.fac-report-root .fac-signoff-item .fac-so-line { border-bottom: 1px solid var(--fac-ink); height: 22px; }
.fac-report-root .fac-signoff-item .fac-so-caption { font-size: 9.5px; font-style: italic; color: var(--fac-grey); margin-bottom: 6px; }
.fac-report-root .fac-footer {
  position: absolute; left: 15mm; right: 15mm; bottom: 8mm;
  border-top: 1.5px solid var(--fac-platinum); padding-top: 5px;
  display: flex; justify-content: space-between; font-size: 8.5px; color: var(--fac-grey);
}
.fac-report-root .fac-page-break { page-break-before: always; }
`;

interface ReportItem { description: string; code: string; qty: string; amount: string; }

export default function FACReportTemplate({
  documentType = "Document Type",
  referenceNo = "FAC/---/----/---",
  dateIssued = "",
  department = "",
  generatedBy = "System",
  classification = "Internal",
  documentTitle = "Document Title",
  documentSubtitle = "",
  purposeText = "",
  items = [] as ReportItem[],
  totalAmount = "",
  notes = "",
  calloutText = "",
  pageNumber = 1,
  pageCount = 1,
  generatedTimestamp = "",
  logoSrc = "",
  showSignOff = true,
}: {
  documentType?: string; referenceNo?: string; dateIssued?: string; department?: string;
  generatedBy?: string; classification?: string; documentTitle?: string; documentSubtitle?: string;
  purposeText?: string; items?: ReportItem[]; totalAmount?: string; notes?: string;
  calloutText?: string; pageNumber?: number; pageCount?: number; generatedTimestamp?: string;
  logoSrc?: string; showSignOff?: boolean;
}) {
  return (
    <div className="fac-report-root">
      <style>{styles}</style>
      <div className="fac-page">
        <header className="fac-header">
          <div className="fac-logo">
            {logoSrc ? (
              <img src={logoSrc} alt="Fujairah Adventures Centre logo" />
            ) : (
              <div style={{ fontWeight: 700, color: "var(--fac-teal)" }}>FAC</div>
            )}
          </div>
          <div className="fac-org">
            <div className="fac-name-en">FuJairah Adventures Centre</div>
            <div className="fac-name-ar">مركز الفجيرة للمغامرات</div>
          </div>
        </header>

        <div className="fac-title-row">
          <h1>{documentTitle}</h1>
          {dateIssued && <span className="fac-title-date">{dateIssued}</span>}
        </div>

        <div className="fac-meta-block">
          <table>
            <tbody>
              <tr><td className="fac-meta-label">Report No:</td><td className="fac-meta-val">{referenceNo}</td></tr>
              <tr><td className="fac-meta-label">Department:</td><td className="fac-meta-val">{department}</td></tr>
              <tr><td className="fac-meta-label">Generated By:</td><td className="fac-meta-val">{generatedBy}</td></tr>
              <tr><td className="fac-meta-label">Generated On:</td><td className="fac-meta-val">{generatedTimestamp}</td></tr>
            </tbody>
          </table>
        </div>

        <hr className="fac-content-divider" />

        {purposeText && (
          <>
            <div className="fac-section">Report Content</div>
            <p className="fac-body-text">{purposeText}</p>
          </>
        )}

        {items && items.length > 0 && (
          <>
            <table className="fac-data-table">
              <thead>
                <tr>
                  <th>Item / Line Description</th>
                  <th>Code / Ref.</th>
                  <th>Qty / Unit</th>
                  <th>Amount (AED)</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={i} className={i % 2 === 1 ? "fac-alt" : ""}>
                    <td>{item.description}</td>
                    <td>{item.code}</td>
                    <td>{item.qty}</td>
                    <td className="fac-num">{item.amount}</td>
                  </tr>
                ))}
                {totalAmount && (
                  <tr className="fac-total">
                    <td>Total</td><td></td><td></td>
                    <td className="fac-num">{totalAmount}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </>
        )}

        {calloutText && (
          <div className="fac-callout"><b>Note:</b> {calloutText}</div>
        )}

        <div className="fac-notes-section">
          <hr />
          <div className="fac-notes-content">{notes || "No additional notes."}</div>
        </div>

        {showSignOff && (
          <div className="fac-signoff-section">
            <hr />
            <div className="fac-signoff-row">
              {["Prepared By", "Reviewed By", "Approved By"].map((role) => (
                <div className="fac-signoff-item" key={role}>
                  <div className="fac-so-label">{role}</div>
                  <div className="fac-so-line"></div>
                  <div className="fac-so-caption">Signature</div>
                  <div className="fac-so-line"></div>
                  <div className="fac-so-caption">Position &amp; Date</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <footer className="fac-footer">
          <span>Fujairah Adventures Centre</span>
          <span>www.fujairahadventures.ae | Page {pageNumber} of {pageCount}</span>
        </footer>
      </div>
    </div>
  );
}
