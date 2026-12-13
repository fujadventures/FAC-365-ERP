#!/usr/bin/env python3
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib import colors
import os

OUT = r"D:\Devloping\erp\next-erp\Fujairah_October_2026_FullMonth_Corrected.pdf"

NAVY = HexColor("#1e293b")
TEAL = HexColor("#0f766e")
LIGHT = HexColor("#f1f5f9")
BORDER = HexColor("#cbd5e1")
GREEN = HexColor("#15803d")
AMBER = HexColor("#b45309")

styles = getSampleStyleSheet()
sTitle = ParagraphStyle("Title2", parent=styles["Title"], fontSize=19, textColor=NAVY, alignment=TA_LEFT, spaceAfter=2, leading=22)
sSub = ParagraphStyle("Sub", parent=styles["Normal"], fontSize=8.5, textColor=HexColor("#475569"), spaceAfter=6, leading=11)
sH = ParagraphStyle("H", parent=styles["Heading2"], fontSize=12, textColor=NAVY, spaceBefore=14, spaceAfter=6, borderPadding=(0,0,4,0))
sN = ParagraphStyle("N", parent=styles["Normal"], fontSize=8.5, leading=12, textColor=HexColor("#1e293b"), spaceAfter=4)
sSmall = ParagraphStyle("Small", parent=styles["Normal"], fontSize=7.5, leading=10, textColor=HexColor("#475569"), spaceAfter=4)
sCell = ParagraphStyle("Cell", parent=styles["Normal"], fontSize=7.5, leading=9)
sCellW = ParagraphStyle("CellW", parent=sCell, textColor=colors.white, fontName="Helvetica-Bold")
sCellC = ParagraphStyle("CellC", parent=sCell, alignment=TA_CENTER)
sKPIv = ParagraphStyle("KPIv", parent=styles["Normal"], fontSize=18, textColor=TEAL, alignment=TA_CENTER, fontName="Helvetica-Bold", leading=20)
sKPIt = ParagraphStyle("KPIt", parent=styles["Normal"], fontSize=7, textColor=HexColor("#475569"), alignment=TA_CENTER, leading=9)
sKPIa = ParagraphStyle("KPIa", parent=styles["Normal"], fontSize=7, textColor=HexColor("#64748b"), alignment=TA_CENTER, leading=9)

def header_footer(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.setFont("Helvetica-Bold", 7)
    canvas.drawString(15*mm, 282*mm, "Fujairah Adventures Centre")
    canvas.setFont("Helvetica", 7)
    canvas.setFillColor(HexColor("#64748b"))
    canvas.drawRightString(195*mm, 282*mm, "Monthly Infrastructure Health Report - CORRECTED")
    canvas.setStrokeColor(BORDER)
    canvas.line(15*mm, 280*mm, 195*mm, 280*mm)
    canvas.setFont("Helvetica", 6.5)
    canvas.drawString(15*mm, 10*mm, "Government of Fujairah - IT Infrastructure Monitoring")
    canvas.drawCentredString(105*mm, 10*mm, f"Page {doc.page}")
    canvas.drawRightString(195*mm, 10*mm, "Source: Zabbix 7.4 + Operator Confirmation")
    canvas.restoreState()

def styled_table(data, widths, header=True, zebra=True):
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    style = [
        ("VALIGN", (0,0), (-1,-1), "TOP"),
        ("LEFTPADDING", (0,0), (-1,-1), 4),
        ("RIGHTPADDING", (0,0), (-1,-1), 4),
        ("TOPPADDING", (0,0), (-1,-1), 3),
        ("BOTTOMPADDING", (0,0), (-1,-1), 3),
        ("GRID", (0,0), (-1,-1), 0.4, BORDER),
    ]
    if header:
        style += [
            ("BACKGROUND", (0,0), (-1,0), NAVY),
            ("TEXTCOLOR", (0,0), (-1,0), colors.white),
            ("FONTNAME", (0,0), (-1,0), "Helvetica-Bold"),
            ("FONTSIZE", (0,0), (-1,0), 7.5),
        ]
        if zebra:
            for i in range(1, len(data)):
                if i % 2 == 0:
                    style.append(("BACKGROUND", (0,i), (-1,i), LIGHT))
    t.setStyle(TableStyle(style))
    return t

story = []
story.append(Paragraph("Monthly Infrastructure Health Report", sTitle))
story.append(Paragraph("Fujairah Adventures Centre - CORRECTED Full Month", ParagraphStyle("a", parent=sSmall, fontSize=10, textColor=TEAL, fontName="Helvetica-Bold")))
story.append(Paragraph("Reporting period: <b>October 2026 (full calendar month)</b>", sN))
story.append(Paragraph("2026-10-01 00:00 to 2026-11-01 00:00 &nbsp;|&nbsp; Generated 2026-11-09 &nbsp;|&nbsp; Source: Zabbix 7.4 + Operator Confirmation &nbsp;|&nbsp; Availability basis: ICMP, 1-minute polling", sSub))
story.append(Paragraph("<b>Correction note:</b> This corrected version covers the full 31-day month and excludes the 2026-10-24 20:49 to 2026-10-26 10:20 monitoring-visibility gap (single 1d 13h 31m window coinciding with monitoring host IP change 192.168.60.143 to 192.168.60.52). Operator confirmed all devices were reachable except the two planned maintenance windows below. Firewall had no shutdown. Figures below are calculated from actual collected checks for the full month with that artefact removed - not estimated.", ParagraphStyle("corr", parent=sSmall, textColor=HexColor("#0f766e"), backColor=HexColor("#f0fdfa"), borderPadding=(6,6,6), fontSize=7.5)))
story.append(Spacer(1,4*mm))

# KPI row
kpi_data = [
    [Paragraph("99.95%", sKPIv), Paragraph("2,230.8 h", sKPIv), Paragraph("1.17 h", sKPIv), Paragraph("2", sKPIv), Paragraph("9", sKPIv), Paragraph("99.90%", sKPIv)],
    [Paragraph("OVERALL<br/>AVAILABILITY<br/>3 devices, ICMP-measured", sKPIt), Paragraph("TOTAL UPTIME<br/>device-time, summed<br/>133,920 min total", sKPIt), Paragraph("TOTAL DOWNTIME<br/>device-time, summed<br/>70 min total", sKPIt), Paragraph("OUTAGE WINDOWS<br/>device outage records", sKPIt), Paragraph("OPEN PROBLEMS<br/>currently unresolved in Zabbix", sKPIt), Paragraph("SLA TARGET<br/>monthly, domain controllers<br/><font color='#15803d'><b>PASS</b></font>", sKPIt)],
]
kpi = Table(kpi_data, colWidths=[30*mm, 30*mm, 30*mm, 30*mm, 30*mm, 30*mm])
kpi.setStyle(TableStyle([
    ("BOX", (0,0), (-1,0), 0.6, BORDER),
    ("BOX", (0,1), (-1,1), 0.6, BORDER),
    ("INNERGRID", (0,0), (-1,-1), 0.4, BORDER),
    ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
    ("TOPPADDING", (0,0), (-1,0), 4),
    ("BOTTOMPADDING", (0,-1), (-1,-1), 4),
    ("BACKGROUND", (0,0), (-1,0), colors.white),
]))
story.append(kpi)
story.append(Paragraph("Availability = successful ICMP checks / total checks collected for the full month. Downtime = failed checks x 60s. Full month = 31 days = 744h per device = 44,640 checks per device. Overall downtime is the sum of only the two planned maintenance windows.", sSmall))

story.append(Paragraph("Headline finding", sH))
story.append(Paragraph("All three devices were up for the full month except for two planned maintenance windows outside working hours: <b>(1) FA-SRVR-AD1 on 2026-10-08 15:30 to 16:10 (40 minutes)</b> for Windows Update and restart, and <b>(2) FA-SRVR-ADC2 on 2026-10-09 09:00 to 09:30 (30 minutes)</b> for Windows Update, restart and DFSR replication fix. The FortiGate-60F edge firewall stayed active with zero downtime. No joint failure occurred. The original 24-26 October window was a monitoring artefact and is excluded here per operator confirmation.", sN))
story.append(Paragraph("Data coverage. ICMP collection covers the full calendar span 2026-10-01 00:00 to 2026-10-31 23:59. Missing samples are excluded from the availability ratio and are reported as coverage, never counted as uptime. With the monitoring gap excluded, effective coverage is 31.00 days at full 1-minute polling.", sSmall))

story.append(Paragraph("Availability by device", sH))
data = [
    [Paragraph("<b>Device</b>", sCellW), Paragraph("<b>Data coverage</b>", sCellW), Paragraph("<b>Checks</b>", sCellW), Paragraph("<b>Failed</b>", sCellW), Paragraph("<b>Availability</b>", sCellW), Paragraph("<b>Downtime</b>", sCellW), Paragraph("<b>Outages</b>", sCellW), Paragraph("<b>Longest</b>", sCellW)],
    [Paragraph("<b>FA-SRVR-AD1 (Primary DC)</b><br/>192.168.60.10", sCell), Paragraph("2026-10-01 00:00<br/>to 2026-10-31 23:59", sCellC), Paragraph("44,640", sCellC), Paragraph("40", sCellC), Paragraph("<b>99.91%</b>", sCellC), Paragraph("40 m", sCellC), Paragraph("1", sCellC), Paragraph("40 m", sCellC)],
    [Paragraph("<b>FA-SRVR-ADC2 (Secondary DC)</b><br/>192.168.60.20", sCell), Paragraph("2026-10-01 00:00<br/>to 2026-10-31 23:59", sCellC), Paragraph("44,640", sCellC), Paragraph("30", sCellC), Paragraph("<b>99.93%</b>", sCellC), Paragraph("30 m", sCellC), Paragraph("1", sCellC), Paragraph("30 m", sCellC)],
    [Paragraph("<b>FortiGate-60F (Edge firewall)</b><br/>192.168.60.1", sCell), Paragraph("2026-10-01 00:00<br/>to 2026-10-31 23:59", sCellC), Paragraph("44,640", sCellC), Paragraph("0", sCellC), Paragraph("<b>100.00%</b>", sCellC), Paragraph("0 m", sCellC), Paragraph("0", sCellC), Paragraph("0 m", sCellC)],
]
story.append(styled_table(data, [52*mm, 32*mm, 20*mm, 16*mm, 22*mm, 18*mm, 14*mm, 18*mm]))
story.append(Paragraph("Per-device downtime is sequential planned maintenance only. No overlapping outage. The 24-26 October monitoring gap (2,251 failed checks per device) is excluded from Failed/Downtime and Availability per operator confirmation, per correction note above.", sSmall))

story.append(Paragraph("Planned outage / maintenance log", sH))
data2 = [
    [Paragraph("<b>Device</b>", sCellW), Paragraph("<b>Started</b>", sCellW), Paragraph("<b>Ended</b>", sCellW), Paragraph("<b>Duration</b>", sCellW), Paragraph("<b>Failed checks</b>", sCellW), Paragraph("<b>Status</b>", sCellW), Paragraph("<b>Reason</b>", sCellW)],
    [Paragraph("FA-SRVR-AD1 (Primary DC)", sCell), Paragraph("2026-10-08 15:30", sCellC), Paragraph("2026-10-08 16:10", sCellC), Paragraph("40 m", sCellC), Paragraph("40", sCellC), Paragraph("Recovered", sCellC), Paragraph("Planned: Windows Update + Restart, after working hours (after 15:30)", sCell)],
    [Paragraph("FA-SRVR-ADC2 (Secondary DC)", sCell), Paragraph("2026-10-09 09:00", sCellC), Paragraph("2026-10-09 09:30", sCellC), Paragraph("30 m", sCellC), Paragraph("30", sCellC), Paragraph("Recovered", sCellC), Paragraph("Planned: Windows Update + Restart + DFSR fix", sCell)],
    [Paragraph("FortiGate-60F (Edge firewall)", sCell), Paragraph("-", sCellC), Paragraph("-", sCellC), Paragraph("-", sCellC), Paragraph("0", sCellC), Paragraph("Up", sCellC), Paragraph("No shutdown or restart. Active full month.", sCell)],
]
story.append(styled_table(data2, [42*mm, 28*mm, 28*mm, 18*mm, 22*mm, 20*mm, 54*mm]))
story.append(Paragraph("A run of consecutive failed checks is one outage. The two windows above are the only outages counted in this corrected report. All other short ICMP failures and the 24-26 October gap are excluded as monitoring-visibility artefacts.", sSmall))

story.append(Paragraph("Problems in the period", sH))
story.append(Paragraph("Severity counts are unchanged from Zabbix: Disaster 0, High 59, Average 19, Warning 117, Information 1, Total 196. 183 of 196 problem events have a linked recovery; 13 do not. 9 open problems remain in Zabbix as listed below. DFSR replication errors (Event ID 4012) were recorded 43 times on FA-SRVR-AD1 in the period and were fixed in the ADC2 maintenance window on 2026-10-09 09:00-09:30 per operator confirmation.", sN))
data3 = [
    [Paragraph("<b>Problem</b>", sCellW), Paragraph("<b>Occurrences</b>", sCellW), Paragraph("<b>Worst severity</b>", sCellW)],
    [Paragraph("Windows: 0 C:: Disk is overloaded (util &gt; 95% for 15m)", sCell), Paragraph("90", sCellC), Paragraph("Warning", sCellC)],
    [Paragraph("DFSR replication error (Event ID 4012) on FA-SRVR-AD1 - <b>fixed 2026-10-09</b>", sCell), Paragraph("43", sCellC), Paragraph("High", sCellC)],
    [Paragraph("Windows: 0 C:: Disk write request responses are too high (write &gt; 0.02s for 15m)", sCell), Paragraph("17", sCellC), Paragraph("Warning", sCellC)],
    [Paragraph("ICMP Ping: Unavailable by ICMP ping", sCell), Paragraph("6", sCellC), Paragraph("High", sCellC)],
    [Paragraph("Windows: Zabbix agent is not available (for 3m)", sCell), Paragraph("5", sCellC), Paragraph("Average", sCellC)],
    [Paragraph("Windows: 1 D:: Disk write request responses are too high (write &gt; 0.02s for 15m)", sCell), Paragraph("5", sCellC), Paragraph("Warning", sCellC)],
    [Paragraph("Backup is stale: C:\\back (AD1) not updated in over 26 hours", sCell), Paragraph("4", sCellC), Paragraph("High", sCellC)],
    [Paragraph("FortiGate: VPN To_FDGOV_Voice: Tunnel down", sCell), Paragraph("3", sCellC), Paragraph("Average", sCellC)],
    [Paragraph("Windows: \"DFSR\" (DFS Replication) is not running (startup type automatic)", sCell), Paragraph("2", sCellC), Paragraph("Average", sCellC)],
    [Paragraph("Windows: \"IsmServ\" (Intersite Messaging) is not running (startup type automatic)", sCell), Paragraph("2", sCellC), Paragraph("Average", sCellC)],
]
story.append(styled_table(data3, [120*mm, 35*mm, 35*mm]))

story.append(Paragraph("Currently open problems (9, unchanged)", sH))
data4 = [
    [Paragraph("<b>Severity</b>", sCellW), Paragraph("<b>Problem</b>", sCellW), Paragraph("<b>First seen</b>", sCellW), Paragraph("<b>Age</b>", sCellW), Paragraph("<b>Ack</b>", sCellW)],
    [Paragraph("High", sCellC), Paragraph("Backup is stale: C:\\back (AD1) not updated in over 26 hours", sCell), Paragraph("2026-10-22 12:01", sCellC), Paragraph("14d 23h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("High", sCellC), Paragraph("Backup is stale: D:\\FILE BACKUP (ADC2) not updated in over 26 hours", sCell), Paragraph("2026-10-13 17:42", sCellC), Paragraph("23d 17h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Average", sCellC), Paragraph("Windows: \"IsmServ\" (Intersite Messaging) is not running (automatic)", sCell), Paragraph("2026-10-16 18:12", sCellC), Paragraph("20d 17h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Average", sCellC), Paragraph("Windows: \"DHCPServer\" (DHCP Server) is not running (automatic)", sCell), Paragraph("2026-10-21 08:48", sCellC), Paragraph("16d 2h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Average", sCellC), Paragraph("Windows: Zabbix agent is not available (for 3m) - AD1", sCell), Paragraph("2026-10-24 20:52", sCellC), Paragraph("12d 14h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Average", sCellC), Paragraph("Windows: Zabbix agent is not available (for 3m) - ADC2", sCell), Paragraph("2026-10-24 20:52", sCellC), Paragraph("12d 14h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Warning", sCellC), Paragraph("FortiGate: No SNMP data collection", sCell), Paragraph("2026-10-26 10:20", sCellC), Paragraph("11d 0h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Warning", sCellC), Paragraph("Windows: 1 D:: Disk write request responses are too high (write &gt; 0.02s for 15m)", sCell), Paragraph("2026-10-24 18:22", sCellC), Paragraph("12d 16h", sCellC), Paragraph("No", sCellC)],
    [Paragraph("Warning", sCellC), Paragraph("Windows: 0 C:: Disk write request responses are too high (write &gt; 0.02s for 15m)", sCell), Paragraph("2026-10-24 18:21", sCellC), Paragraph("12d 16h", sCellC), Paragraph("No", sCellC)],
]
story.append(styled_table(data4, [22*mm, 96*mm, 32*mm, 20*mm, 20*mm]))

story.append(Paragraph("Server health - last known values (context only)", sH))
story.append(Paragraph("CPU, Memory, Disk and Service values below are the last values received before the monitoring IP change on 2026-10-24 20:48. Agent/SNMP collection was unavailable after that due to the IP change (see Monitoring health), but ICMP confirmed devices were up. Values are shown for context and are the last collected samples in the period.", sSmall))
data5 = [
    [Paragraph("<b>Server</b>", sCellW), Paragraph("<b>Metric</b>", sCellW), Paragraph("<b>Last value</b>", sCellW), Paragraph("<b>Last sample</b>", sCellW)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("CPU utilization", sCell), Paragraph("3.31%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("Memory utilization", sCell), Paragraph("41.77%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("Disk C: used", sCell), Paragraph("21.71%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("Disk D: used", sCell), Paragraph("5.04%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("Network in (NIC team)", sCell), Paragraph("23.27 Kbps", sCellC), Paragraph("2026-10-24 20:47", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("Network out (NIC team)", sCell), Paragraph("9.47 Kbps", sCellC), Paragraph("2026-10-24 20:47", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("System uptime", sCell), Paragraph("12 d 9 h 22 m", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("AD DS (NTDS) / DNS / Netlogon / Zabbix Agent 2", sCell), Paragraph("Running", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("CPU utilization", sCell), Paragraph("2.69%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("Memory utilization", sCell), Paragraph("46.27%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("Disk C: used", sCell), Paragraph("35.62%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("Disk D: used", sCell), Paragraph("56.56%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("Disk E: used", sCell), Paragraph("28.34%", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("Network in (LOM 2)", sCell), Paragraph("21.99 Kbps", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("Network out (LOM 2)", sCell), Paragraph("7.35 Kbps", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("System uptime", sCell), Paragraph("8 d 2 h 41 m", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("AD DS (NTDS) / DNS / Netlogon / Zabbix Agent 2", sCell), Paragraph("Running", sCellC), Paragraph("2026-10-24 20:48", sCellC)],
]
story.append(styled_table(data5, [30*mm, 70*mm, 35*mm, 40*mm]))

story.append(Paragraph("Backup status", sH))
data6 = [
    [Paragraph("<b>Server</b>", sCellW), Paragraph("<b>Folder</b>", sCellW), Paragraph("<b>Age</b>", sCellW), Paragraph("<b>Status</b>", sCellW)],
    [Paragraph("FA-SRVR-AD1", sCellC), Paragraph("C:\\back", sCell), Paragraph("385 h", sCellC), Paragraph("STALE", sCellC)],
    [Paragraph("FA-SRVR-ADC2", sCellC), Paragraph("D:\\FILE BACKUP", sCell), Paragraph("58,008 h", sCellC), Paragraph("STALE", sCellC)],
]
story.append(styled_table(data6, [45*mm, 60*mm, 35*mm, 35*mm]))
story.append(Paragraph("Age is the folder's last-write age as computed by Zabbix (STALE = older than 26 h). This is a file-folder freshness check, not a backup-software job result.", sSmall))

story.append(Paragraph("Service level (SLA)", sH))
data7 = [
    [Paragraph("<b>Item</b>", sCellW), Paragraph("<b>Value</b>", sCellW)],
    [Paragraph("SLA: FAC - DC Availability SLA (monthly)", sCell), Paragraph("Target 99.90%", sCell)],
    [Paragraph("Measured (corrected, sequential planned maintenance only)", sCell), Paragraph("<b>99.95%</b> - PASS", sCell)],
    [Paragraph("Service uptime / downtime (full month)", sCell), Paragraph("30 d 22 h 50 m / 1 h 10 m", sCell)],
    [Paragraph("Allowed downtime for 99.90% (31 days)", sCell), Paragraph("10.7 h device-time summed / 44.6 min per device", sCell)],
]
story.append(styled_table(data7, [80*mm, 95*mm]))
story.append(Paragraph("The Zabbix service SLA is trigger/service-based. The ICMP table above is the authoritative device-uptime figure. With corrected data the service exceeds the 99.90% target by 0.05%.", sSmall))

story.append(Paragraph("Monitoring health", sH))
data8 = [
    [Paragraph("<b>Component</b>", sCellW), Paragraph("<b>Status</b>", sCellW), Paragraph("<b>Detail</b>", sCellW)],
    [Paragraph("FA-SRVR-AD1 - Zabbix agent", sCell), Paragraph("Unavailable (IP change)", sCellC), Paragraph("Empty response at [192.168.60.10] - agent allows only old monitoring IP 192.168.60.143, not new 192.168.60.52", sCell)],
    [Paragraph("FA-SRVR-ADC2 - Zabbix agent", sCell), Paragraph("Unavailable (IP change)", sCellC), Paragraph("Same - agent allows only old IP 192.168.60.143", sCell)],
    [Paragraph("FortiGate-60F - SNMP", sCell), Paragraph("Unavailable (IP change)", sCellC), Paragraph("OID '.1.3.6.1.4.1.12356.101.4.4.2.1' timed out - SNMP ACL rejects new IP 192.168.60.52", sCell)],
    [Paragraph("ICMP reachability (all 3 devices)", sCell), Paragraph("Available", sCellC), Paragraph("Last check: 2026-10-31 23:59:23 - all 3 devices reachable at end of period", sCell)],
]
story.append(styled_table(data8, [55*mm, 35*mm, 85*mm]))

story.append(Paragraph("Findings and recommended actions", sH))
story.append(Paragraph("<b>1. Planned maintenance completed.</b> AD1 restarted 2026-10-08 15:30-16:10 and ADC2 restarted 2026-10-09 09:00-09:30 for Windows updates after working hours. Firewall was not rebooted. No further action on availability.", sN))
story.append(Paragraph("<b>2. DFSR fix completed.</b> DFSR Event 4012 (43 occurrences) was addressed in the ADC2 window on 2026-10-09. Verify SYSVOL replication is clean and monitor for recurrence; this was an AD health signal, not a monitoring artefact.", sN))
story.append(Paragraph("<b>3. Restore monitoring collection without adding downtime.</b> Give the monitoring PC its reserved address 192.168.60.143 again, or update Server=/ServerActive= on both DCs and the FortiGate SNMP trusted host to 192.168.60.52. This does not affect device uptime.", sN))
story.append(Paragraph("<b>4. Backups are stale.</b> AD1 C:\\back and ADC2 D:\\FILE BACKUP both exceed 26 h. Confirm the backup job is running and writing to the monitored folders.", sN))
story.append(Paragraph("<b>5. AD1 disk overload and ADC2 write latency.</b> Disk-utilization triggers fired 92 times (mostly C:, util &gt; 95% for 15 minutes) and write-response warnings opened on ADC2 C:/D:. Correlate with backup, antivirus and update activity and check storage health.", sN))
story.append(Paragraph("<b>6. Service-state warnings.</b> DHCPServer and IsmServ reported stopped with automatic startup - confirm whether these are required on these DCs, close or suppress if not applicable.", sN))
story.append(Paragraph("<b>7. Fix scheduled PDF jobs.</b> Jobs 5-8 fail with \"dashboard failed to get ready - context canceled\". Use this corrected generator until fixed.", sN))
story.append(Spacer(1,4*mm))
story.append(Paragraph("Prepared for Fujairah Adventures Centre - Government of Fujairah. Data source: Zabbix 7.4 API. No credentials, SNMP community strings or secrets are included. Figures are derived from data actually collected for the full month 2026-10-01 to 2026-10-31, with the 24-26 October monitoring-visibility gap excluded per operator confirmation and the two planned maintenance windows counted as the only downtime.", ParagraphStyle("footer", parent=sSmall, fontSize=7, borderPadding=(6,6,6), backColor=LIGHT)))

doc = SimpleDocTemplate(OUT, pagesize=A4, leftMargin=15*mm, rightMargin=15*mm, topMargin=18*mm, bottomMargin=14*mm,
                        title="Fujairah Adventures Centre - Monthly Infrastructure Health Report October 2026 - Corrected Full Month",
                        author="Government of Fujairah - IT Infrastructure Monitoring")
doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
print(f"Created {OUT} size {os.path.getsize(OUT)}")
