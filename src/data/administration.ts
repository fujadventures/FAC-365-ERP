import type { AdminLetter, AdminMeeting, AdminDocument, AdminTask, AdminNotification } from '@/types';

export const INITIAL_LETTERS: AdminLetter[] = [
  { id: 'ADM-LTR-P3GSCQ', letterNo: 'IN/001/2026', date: '2025-12-31', subject: 'الالتزام بكافة الاجراءات و الأنظمة المالية', type: 'External', recipient: 'Administration', description: 'الالتزام بكافة الاجراءات و الأنظمة المالية', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_1_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/1_26.pdf"}], comments: [], sentDate: '2025-12-31', direction: 'Incoming', senderName: 'مكتب ولي العهد', senderDept: 'مكتب ولي العهد', referenceNo: '1/26' },
  { id: 'ADM-LTR-EIMOJT', letterNo: 'IN/002/2026', date: '2026-02-04', subject: 'الإلتزام بالإجراءات النظامية', type: 'External', recipient: 'Administration', description: 'الإلتزام بالإجراءات النظامية', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_2_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/02_26.pdf"}], comments: [], sentDate: '2026-02-04', direction: 'Incoming', senderName: 'مكتب ولي العهد', senderDept: 'مكتب ولي العهد', referenceNo: '2/26' },
  { id: 'ADM-LTR-QPEPWU', letterNo: 'IN/003/2026', date: '2026-02-09', subject: 'رسوم الدورات التدريبية المقدمة لشركات المغامرات', type: 'External', recipient: 'Administration', description: 'رسوم الدورات التدريبية المقدمة لشركات المغامرات', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_3_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/03_26.pdf"},{"name":"Scan_3_26_b.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/3_26.pdf"}], comments: [], sentDate: '2026-02-09', direction: 'Incoming', senderName: 'مكتب ولي العهد', senderDept: 'مكتب ولي العهد', referenceNo: '3/26' },
  { id: 'ADM-LTR-KQFQXN', letterNo: 'IN/004/2026', date: '2026-02-11', subject: 'تصوير برومو مسرحية عيد الفطر 2026', type: 'External', recipient: 'Administration', description: 'تصوير برومو مسرحية عيد الفطر 2026', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_4_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/04_26.pdf"}], comments: [], sentDate: '2026-02-11', direction: 'Incoming', senderName: 'اكاديمية الفجيرة للفنون الجميلة', senderDept: 'اكاديمية الفجيرة للفنون الجميلة', referenceNo: '4/26' },
  { id: 'ADM-LTR-S66W23', letterNo: 'IN/005/2026', date: '2026-02-24', subject: 'طلب الموافقة على بدء اجراءات دورة الضبط القضائي لعدد 6 موظفين', type: 'External', recipient: 'Administration', description: 'طلب الموافقة على بدء اجراءات دورة الضبط القضائي لعدد 6 موظفين', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_5_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/5_26.pdf"}], comments: [], sentDate: '2026-02-24', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '5/26' },
  { id: 'ADM-LTR-6HWOAV', letterNo: 'IN/006/2026', date: '2026-02-24', subject: 'فعاليات الجري لحرس  الرئاسة', type: 'External', recipient: 'Administration', description: 'فعاليات الجري لحرس  الرئاسة', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_6_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/6_26.pdf"}], comments: [], sentDate: '2026-02-24', direction: 'Incoming', senderName: 'قيادة حرس الرسالة', senderDept: 'قيادة حرس الرسالة', referenceNo: '6/26' },
  { id: 'ADM-LTR-JHS0HJ', letterNo: 'IN/007/2026', date: '2026-03-03', subject: 'اجازة', type: 'External', recipient: 'Administration', description: 'اجازة', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_7_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/07_26.pdf"}], comments: [], sentDate: '2026-03-03', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '7/26' },
  { id: 'ADM-LTR-0VFGEC', letterNo: 'IN/008/2026', date: '2026-04-14', subject: 'تقييم الاداء الاستراتيجي " للربع الأول " من عام 2026م', type: 'External', recipient: 'Administration', description: 'تقييم الاداء الاستراتيجي " للربع الأول " من عام 2026م', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_8_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/8_26.pdf"}], comments: [], sentDate: '2026-04-14', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '8/26' },
  { id: 'ADM-LTR-81XYGT', letterNo: 'IN/009/2026', date: '2026-04-14', subject: 'قرار اداري رقم 18 بشأن تشكيل لجنة تقييم الاداء للربع  الاول 2026', type: 'External', recipient: 'Administration', description: 'قرار اداري رقم 18 بشأن تشكيل لجنة تقييم الاداء للربع  الاول 2026', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_9_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/9_26.pdf"}], comments: [], sentDate: '2026-04-14', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '9/26' },
  { id: 'ADM-LTR-Y9U4HF', letterNo: 'IN/010/2026', date: '2026-05-05', subject: 'الموافقة على المشاركة في القمة الرياضية العالمية 2026م - مدريد', type: 'External', recipient: 'Administration', description: 'الموافقة على المشاركة في القمة الرياضية العالمية 2026م - مدريد', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_10_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/10_26.pdf"}], comments: [], sentDate: '2026-05-05', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '10/26' },
  { id: 'ADM-LTR-1FXBFR', letterNo: 'IN/011/2026', date: '2026-05-07', subject: 'الانشطة الرياضية ( تسلق الجبال )', type: 'External', recipient: 'Administration', description: 'الانشطة الرياضية ( تسلق الجبال )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_11_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/11_26.pdf"}], comments: [], sentDate: '2026-05-07', direction: 'Incoming', senderName: 'شرطة الفجيرة', senderDept: 'شرطة الفجيرة', referenceNo: '11/26' },
  { id: 'ADM-LTR-835G4I', letterNo: 'IN/012/2026', date: '2026-06-02', subject: 'مناقشة الاستعداد لتقييم الأداء الإستراتيجي للربع الثاني من 2026م', type: 'External', recipient: 'Administration', description: 'مناقشة الاستعداد لتقييم الأداء الإستراتيجي للربع الثاني من 2026م', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_12_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/12_26.pdf"}], comments: [], sentDate: '2026-06-02', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '12/26' },
  { id: 'ADM-LTR-P1QKL5', letterNo: 'IN/013/2026', date: '2026-06-17', subject: 'الاجازات ومهمات العمل', type: 'External', recipient: 'Administration', description: 'الاجازات ومهمات العمل', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_13_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/وارد%202026/SCAN/13_26.pdf"}], comments: [], sentDate: '2026-06-17', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '13/26' },
  { id: 'ADM-LTR-W11ZKC', letterNo: 'IN/014/2026', date: '2026-06-17', subject: 'شراء جهاز حاسوب', type: 'External', recipient: 'Administration', description: 'شراء جهاز حاسوب', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_14_26.pdf","type":"application/pdf","size":0,"url":"C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\وارد 2026\\SCAN\\14_26.pdf"}], comments: [], sentDate: '2026-06-17', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '14/26' },
  { id: 'ADM-LTR-MM09LF', letterNo: 'IN/015/2026', date: '2026-06-17', subject: 'تقييم الاداء الاستراتيجي " للربع الثاني " من عام 2026م', type: 'External', recipient: 'Administration', description: 'تقييم الاداء الاستراتيجي " للربع الثاني " من عام 2026م', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_15_26.pdf","type":"application/pdf","size":0,"url":"C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\وارد 2026\\SCAN\\15_26.pdf"}], comments: [], sentDate: '2026-06-17', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '15/26' },
  { id: 'ADM-LTR-DKIEUD', letterNo: 'IN/016/2026', date: '2026-05-05', subject: 'الخطة الاستراتيجية', type: 'External', recipient: 'Administration', description: 'الخطة الاستراتيجية', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_16_26.pdf","type":"application/pdf","size":0,"url":"C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\وارد 2026\\SCAN\\16_26.pdf"}], comments: [], sentDate: '2026-05-05', direction: 'Incoming', senderName: 'مكتب سمو ولي العهد', senderDept: 'مكتب سمو ولي العهد', referenceNo: '16/26' },
  { id: 'ADM-LTR-TGOAES', letterNo: 'OUT/001/2026', date: '2026-01-12', subject: 'رسالة لمن يهمه الأمر ( تسهيل اجراءات اصدار تأشيرة مصطفى )', type: 'External', recipient: 'نقطة الدخول الى سلطنة عمان', description: 'رسالة لمن يهمه الأمر ( تسهيل اجراءات اصدار تأشيرة مصطفى )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_01_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/01_2026.pdf"}], comments: [], sentDate: '2026-01-12', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '01/26' },
  { id: 'ADM-LTR-GZZ5G7', letterNo: 'OUT/002/2026', date: '2026-01-13', subject: 'إصدار براءة ذمة مالية', type: 'External', recipient: 'الدائرة المالية', description: 'إصدار براءة ذمة مالية', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_02_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/2_2026.pdf"}], comments: [], sentDate: '2026-01-13', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '02/26' },
  { id: 'ADM-LTR-P04I55', letterNo: 'OUT/003/2026', date: '2026-01-14', subject: 'طلب انهاء اجراءات الاستقاله ( سارة الخالدي )', type: 'External', recipient: 'دائرة الموارد البشرية', description: 'طلب انهاء اجراءات الاستقاله ( سارة الخالدي )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_03_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/03_26.pdf"}], comments: [], sentDate: '2026-01-14', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '03/26' },
  { id: 'ADM-LTR-UG4P48', letterNo: 'OUT/004/2026', date: '2026-01-19', subject: 'اقرار تنازل عن بدل سكن ( استرجعت )', type: 'External', recipient: 'دائرة الموارد البشرية', description: 'اقرار تنازل عن بدل سكن ( استرجعت )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [], comments: [], sentDate: '2026-01-19', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '4/26' },
  { id: 'ADM-LTR-BSQ8H6', letterNo: 'OUT/005/2026', date: '2026-01-20', subject: 'طلب السماح باستخدام قلعة الحيل .', type: 'External', recipient: 'دائرة الفجيرة للسياحة والاثار', description: 'طلب السماح باستخدام قلعة الحيل .', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_05_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/05_26.pdf"}], comments: [], sentDate: '2026-01-20', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '05/26' },
  { id: 'ADM-LTR-FIA790', letterNo: 'OUT/006/2026', date: '2026-01-26', subject: 'طلب زيارة سمو الشيخ محمد بن حمد الشرقي لمخيم جبل الحمري', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب زيارة سمو الشيخ محمد بن حمد الشرقي لمخيم جبل الحمري', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_06_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/06_26.pdf"}], comments: [], sentDate: '2026-01-26', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '06/26' },
  { id: 'ADM-LTR-K14DKG', letterNo: 'OUT/007/2026', date: '2026-01-26', subject: 'الى من يهمه الامر', type: 'External', recipient: 'ساعد', description: 'الى من يهمه الامر', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_07_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/07_26.pdf"}], comments: [], sentDate: '2026-01-26', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '07/26' },
  { id: 'ADM-LTR-JSLHIF', letterNo: 'OUT/008/2026', date: '2026-02-03', subject: 'تجديد اقامة ( امجد )', type: 'External', recipient: 'ادارة الجوازات - الديوان الاميري', description: 'تجديد اقامة ( امجد )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_08_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/08_24.pdf"}], comments: [], sentDate: '2026-02-03', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '08/26' },
  { id: 'ADM-LTR-8HBLJO', letterNo: 'OUT/009/2026', date: '2026-02-16', subject: 'طلب اجتماع لمناقشة مشروع تطوير مناطق التخييم في امارة الفجيرة', type: 'External', recipient: 'هيئة الفجيرة للبيئة', description: 'طلب اجتماع لمناقشة مشروع تطوير مناطق التخييم في امارة الفجيرة', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_09_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/09_26.pdf"}], comments: [], sentDate: '2026-02-16', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '09/26' },
  { id: 'ADM-LTR-4ROCNB', letterNo: 'OUT/010/2026', date: '2026-02-16', subject: 'طلب اعداد البلاغات والحوادث المسجلة في المسارات', type: 'External', recipient: 'إدارة الدفاع المدني - الفجيرة', description: 'طلب اعداد البلاغات والحوادث المسجلة في المسارات', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_10_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/10_26.pdf"}], comments: [], sentDate: '2026-02-16', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '10/26' },
  { id: 'ADM-LTR-KA1QZQ', letterNo: 'OUT/011/2026', date: '2026-02-17', subject: 'طلب الموافقة على بدء اجراءات دورة الضبط القضائي لعدد 6 موظفين', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب الموافقة على بدء اجراءات دورة الضبط القضائي لعدد 6 موظفين', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_11_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/11_26.pdf"}], comments: [], sentDate: '2026-02-17', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '11/26' },
  { id: 'ADM-LTR-UUHO7Y', letterNo: 'OUT/012/2026', date: '2026-02-25', subject: 'طلب توفير متطلبات تنظيم فعالية جري مجتمعية على كورنيش الفجيرة', type: 'External', recipient: 'مدير بلدية الفجيرة', description: 'طلب توفير متطلبات تنظيم فعالية جري مجتمعية على كورنيش الفجيرة', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_12_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/12_26.pdf"}], comments: [], sentDate: '2026-02-25', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '12/26' },
  { id: 'ADM-LTR-GJ6CG1', letterNo: 'OUT/013/2026', date: '2026-02-25', subject: 'التنسيق بشأن مشاركة الأسر المنتجة في فعالية الجري المجتمعية – كورنيش الفجيرة', type: 'External', recipient: 'الجمعية الخيرية في الفجيرة - مؤسسة غرس', description: 'التنسيق بشأن مشاركة الأسر المنتجة في فعالية الجري المجتمعية – كورنيش الفجيرة', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_13_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/13_26.pdf"}], comments: [], sentDate: '2026-02-25', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '13/26' },
  { id: 'ADM-LTR-BZNMET', letterNo: 'OUT/014/2026', date: '2026-02-25', subject: 'تجديد بطاقة العمل ( امجد )', type: 'External', recipient: 'مدير إدارة الجوازات – الديوان الأميري', description: 'تجديد بطاقة العمل ( امجد )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_14_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/14_26.pdf"}], comments: [], sentDate: '2026-02-25', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '14/26' },
  { id: 'ADM-LTR-SSTFLT', letterNo: 'OUT/015/2026', date: '2026-02-25', subject: 'طلب الموافقة على إجازة مدير مركز الفجيرة للمغامرات .', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب الموافقة على إجازة مدير مركز الفجيرة للمغامرات .', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_15_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/15_2.pdf"}], comments: [], sentDate: '2026-02-25', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '15/26' },
  { id: 'ADM-LTR-MVW2QN', letterNo: 'OUT/016/2026', date: '2026-03-30', subject: 'طلب صيانة وإعادة تأهيل شارع جبل الحمري نتيجة أضرار السيول و الأمطار (مارس 2026)', type: 'External', recipient: 'دائرة الأشغال و الزراعة - دبا الفجيرة', description: 'طلب صيانة وإعادة تأهيل شارع جبل الحمري نتيجة أضرار السيول و الأمطار (مارس 2026)', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_16_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/16_26.pdf"}], comments: [], sentDate: '2026-03-30', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '16/26' },
  { id: 'ADM-LTR-81W97B', letterNo: 'OUT/017/2026', date: '2026-03-30', subject: 'طلب صيانة وإعادة تأهيل شارع جبل الحمري نتيجة أضرار السيول و الأمطار (مارس 2026)', type: 'External', recipient: 'دائرة الأشغال و الزراعة -  الفجيرة', description: 'طلب صيانة وإعادة تأهيل شارع جبل الحمري نتيجة أضرار السيول و الأمطار (مارس 2026)', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_17_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/17_26.pdf"}], comments: [], sentDate: '2026-03-30', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '17/26' },
  { id: 'ADM-LTR-64H35I', letterNo: 'OUT/018/2026', date: '2026-03-31', subject: 'طلب تزويدنا بالمخططات الهندسية والكهربائية و الصحية', type: 'External', recipient: 'بلدية الفجيرة', description: 'طلب تزويدنا بالمخططات الهندسية والكهربائية و الصحية', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_18_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/18_26.pdf"}], comments: [], sentDate: '2026-03-31', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '18/26' },
  { id: 'ADM-LTR-F8ZKRP', letterNo: 'OUT/019/2026', date: '2026-04-02', subject: 'طلب صيانة الشارع المؤدي الى منصة المشاهدة في حديقة الفجيرة للمغامرات', type: 'External', recipient: 'دائرة الأشغال والزراعة', description: 'طلب صيانة الشارع المؤدي الى منصة المشاهدة في حديقة الفجيرة للمغامرات', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_19_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/19_26.pdf"}], comments: [], sentDate: '2026-04-02', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '19/26' },
  { id: 'ADM-LTR-H504FT', letterNo: 'OUT/020/2026', date: '2026-04-06', subject: 'طلب تسهيل بدء إجراءات دورة الضبط القضائي', type: 'External', recipient: 'مدير الديوان الأميري', description: 'طلب تسهيل بدء إجراءات دورة الضبط القضائي', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_20_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/20_26.pdf"}], comments: [], sentDate: '2026-04-06', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '20/26' },
  { id: 'ADM-LTR-V8D3CN', letterNo: 'OUT/021/2026', date: '2026-04-15', subject: 'طلب تزويديا بالموازنة المعتمدة لمركز الفجيرة للمغامرات لعام 2026 (مفصلة بالأبواب)', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب تزويديا بالموازنة المعتمدة لمركز الفجيرة للمغامرات لعام 2026 (مفصلة بالأبواب)', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_21_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/21_26.pdf"}], comments: [], sentDate: '2026-04-15', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '21/26' },
  { id: 'ADM-LTR-3OIMNQ', letterNo: 'OUT/022/2026', date: '2026-04-21', subject: 'طلب توجيه بشأن آلية التواصل مع مؤسسة أداء', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب توجيه بشأن آلية التواصل مع مؤسسة أداء', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [], comments: [], sentDate: '2026-04-21', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '22/26' },
  { id: 'ADM-LTR-B08UN4', letterNo: 'OUT/023/2026', date: '2026-04-21', subject: 'طلب توجيه بشأن استغلال إيرادات الدورات التدريبية لمركز الفجيرة للمغامرات', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب توجيه بشأن استغلال إيرادات الدورات التدريبية لمركز الفجيرة للمغامرات', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [], comments: [], sentDate: '2026-04-21', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '23/26' },
  { id: 'ADM-LTR-TTYY6F', letterNo: 'OUT/024/2026', date: '2026-04-24', subject: 'طلب الموافقة على المشاركة في القمة الرياضية العالمية 2026 – مدريد', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب الموافقة على المشاركة في القمة الرياضية العالمية 2026 – مدريد', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_24_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/24_26.pdf"}], comments: [], sentDate: '2026-04-24', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '24/26' },
  { id: 'ADM-LTR-O8A6H1', letterNo: 'OUT/025/2026', date: '2026-04-27', subject: 'طلب تكريم فريق الإنقاذ التطوعي في مركز الفجيرة للمغامرات', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب تكريم فريق الإنقاذ التطوعي في مركز الفجيرة للمغامرات', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_25_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/25_26.pdf"}], comments: [], sentDate: '2026-04-27', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '25/26' },
  { id: 'ADM-LTR-P3N8LF', letterNo: 'OUT/027/2026', date: '2026-04-30', subject: 'الموافقة على إيقاف أنشطة المغامرات', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'الموافقة على إيقاف أنشطة المغامرات', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_27_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/27_26.pdf"}], comments: [], sentDate: '2026-04-30', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '27/26' },
  { id: 'ADM-LTR-X45H2N', letterNo: 'OUT/028/2026', date: '2026-05-20', subject: 'افادة راتب لشهر 4 ( بينة اليماحي )', type: 'External', recipient: 'بنك دبي الاسلامي', description: 'افادة راتب لشهر 4 ( بينة اليماحي )', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_28_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/28_26.pdf"}], comments: [], sentDate: '2026-05-20', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '28/26' },
  { id: 'ADM-LTR-HM9FOF', letterNo: 'OUT/029/2026', date: '2026-06-03', subject: 'طلب مخاطبة دائرة الموارد البشرية بشأن صرف راتب شهر مايو 2026 للموظف رامي', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'طلب مخاطبة دائرة الموارد البشرية بشأن صرف راتب شهر مايو 2026 للموظف رامي', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_29_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/29_26.pdf"}], comments: [], sentDate: '2026-06-03', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '29/26' },
  { id: 'ADM-LTR-KNR2KB', letterNo: 'OUT/030/2026', date: '2026-06-10', subject: 'طلب تعاون في المبادرات والانشطة البحرية المجتمعية', type: 'External', recipient: 'جمعية الامارات للغوص', description: 'طلب تعاون في المبادرات والانشطة البحرية المجتمعية', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_30_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/30_26.pdf"}], comments: [], sentDate: '2026-06-10', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '30/26' },
  { id: 'ADM-LTR-Q66N8U', letterNo: 'OUT/031/2026', date: '2026-06-09', subject: 'لا مانع لشراء جهاز حاسوب', type: 'External', recipient: 'مكتب سمو ولي العهد', description: 'لا مانع لشراء جهاز حاسوب', priority: 'Medium', status: 'Approved', createdBy: 'system', createdByName: 'System', attachments: [{"name":"Scan_31_26.pdf","type":"application/pdf","size":0,"url":"https://fujadventures-my.sharepoint.com/personal/mozoun_fujairahadventures_ae/Documents/Desktop/2026/صادر%202026/SCAN/31_26.pdf"}], comments: [], sentDate: '2026-06-09', direction: 'Outgoing', senderName: 'Fujairah Adventures Centre', senderDept: 'Administration', referenceNo: '31/26' }
];
export const INITIAL_MEETINGS: AdminMeeting[] = [
  { id: 'ADM-MTG-8V6XTW', title: 'اجتماع في المكتب', date: '2026-01-05', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-26TZ53', title: 'اجتماع لإعتماد السياسات ( شروق ، فادي )', date: '2026-01-06', time: '11:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-VK59AS', title: 'اجتماع مناقشة تقييم اداء الموظفين + خطط 2026 ( فادي ، شروق ، مزون ) | اجتماع مع وزارة الرياضه', date: '2026-01-07', time: '11:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-81V1KH', title: 'اجتماع مع الدكتور راي و اسماء الكعبي ( مكتب دعم صنع القرار ) | اجتماع مع كلومبيا ( اونلاين )   - اجتماع مع اتحاد الرياضة للجميع', date: '2026-01-08', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-DGLAQX', title: 'اجتماع زيارات ميدانية مع كولومبيا', date: '2026-01-09', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-PSFQ9C', title: 'تقييم الآداء مع الموظفين ( المفتشين ، بينة )', date: '2026-01-13', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-VQM43G', title: 'اجتماع مع هيئة البيئة و الفجيرة للعطلات ( وادي الوريعة ) | زيارات ميدانية', date: '2026-01-14', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-2F5CCS', title: 'اجتماع مع المستشار فادي و الفريق ( مصطفى ، محمد ابوبكر ، مزون ، شروق )', date: '2026-01-15', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-58OX71', title: 'وزارة الرياضة ( دبي )', date: '2026-01-19', time: '11:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-62FPB9', title: 'بودكاست مع الأمم المتحدة ( دبي )', date: '2026-01-20', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-KB9VF5', title: 'اجتماع في مكتب الإستراتيجية ( الإستراتيجية ، البيئة ، هيئة السياحة، GIS ) | زيارة نادي خورفكان ( تكريم المركز )', date: '2026-01-21', time: '11:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-KC7DTO', title: 'اجتماع في الحديقة مع هيئة الفجيرة للبيئة و الفجيرة للعطلات ( عشاء عمل )', date: '2026-01-22', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-LYE69O', title: 'زيارة محمية الطويين مع مصطفى( بخصوص ملتقى الإعلاميين ) | اجتماع مع شركة كولومبيا بخصوص مهرجان كولومبيا للمشي الجبلي', date: '2026-01-23', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-D7AC4S', title: 'اجتماع مع الدكتور راي - اجتماع مع قسم الاستراتيجية و المستشار | اجتماع مع طارق زيدان - كولومبيا ( اونلاين )', date: '2026-01-27', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-0DY5UB', title: 'اجتماع مع المدير التنفيذي لآداء | اجتماع مع الخارجية', date: '2026-01-28', time: '11:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-GUCF54', title: 'الورشة الثقافية | محاضرة في مجلس محمد بن حمد ( قصر الرميلة )', date: '2026-01-29', time: '08:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-YJWZKF', title: 'يوم تواصل مع الموظفين ( رحلة خارجية )', date: '2026-01-30', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر يناير 2026' },
  { id: 'ADM-MTG-N2728T', title: 'اجتماع مع الفجيرة للعطلات (تنظيم رحلات وادي الوريعة)', date: '2026-02-02', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-P78QQD', title: 'اجتماع في المكتب الخاص | اجتماع مع تقنية المعلومات ( أداء )', date: '2026-02-04', time: '11:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-ORYVDV', title: 'اجتماع مع الأمم المتحدة للسياحة ( Online )', date: '2026-02-05', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-P2GB2P', title: 'مؤمر الفجيرة الدولي لأبحاث النحل', date: '2026-02-09', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-40XI7G', title: 'اجتماع مع قسم المالية', date: '2026-02-10', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-8F4INL', title: 'ورشة مع أداء | اجتماع مع الأمم المتحدة للسياحة', date: '2026-02-11', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-3VXDXL', title: 'اجتماع عرض تقرير المتابعة والتقييم مع جميع الموظفين | اجتماع مع ريبال لمراجعة اداء الحديقة', date: '2026-02-12', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-T2J6QE', title: 'اجتماع مع المدراء الماليين | اجتماع مع قسم الإستثمار - اجتماع مع اللجنة الوطنية للمغامرات و التسلق ( في الحديقة )', date: '2026-02-13', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-XAPBWO', title: 'اجتماع مع هيئة الفجيرة للبيئة بخصوص مشاريع التخييم  ( في وادي الوريعة )', date: '2026-02-17', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-WX10MO', title: 'اجتماع مع غايه و عبدالباسط ( بخصوص نقل عبدالباسط من قسم المالية الى الفعاليات )', date: '2026-02-18', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-M7H1YS', title: 'اجتماع مع فريق اداء', date: '2026-02-19', time: '16:30', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-JSX366', title: 'اجتماع مع عبدالباسط و غايه و حليمة الكندي | اجتماع مع مدير اداء', date: '2026-02-23', time: '10:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-LMFZ6S', title: 'اجتماع اللجنة الثقافية | افطار جماعي مع الموظفين', date: '2026-02-24', time: '09:00', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-MK4CF0', title: 'اجتماع مع شركة معدات المغامرات', date: '2026-02-25', time: '10:45', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر فبراير 2026' },
  { id: 'ADM-MTG-52DRMC', title: 'اجازة سنوية من تاريخ 02/03/2026 الى تاريخ 23/03/2026 | التأخير بسبب الظروف الراهنة', date: '2026-03-02', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-B3X0TW', title: 'المباشرة', date: '2026-03-23', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-N4TQGZ', title: 'اجتماع مع رؤساء الأقسام ( غاية ، بينة ) بخصوص تحديثات الأقسام و المتطلبات | اجتماع مع مكتب ولي العهد بخصوص البرنامج الصيفي', date: '2026-03-24', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-S2KLOP', title: 'اجتماع مع حليمة الكندي ، اجتماع مع حليمة الكعبي | اجتماع مع مكتب دعم اتخاذ القرار', date: '2026-03-25', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-O6JNT3', title: 'اجتماع مع طارق زيدان بخصوص مسار الحيل', date: '2026-03-26', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-CGBHM0', title: 'اجتماع مع مكتب ولي العهد ( اللجنة الثقافية ) | اجتماع في الوزارة مع اللجنة الوطنية', date: '2026-03-30', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-YURCS7', title: 'اجتماع مع GIS في دائرة السياحة والآثار مع مدراء الجهات  GIS GEO Portal | جولة على المسارات مع مكتب سمو ولي العهد', date: '2026-03-31', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مارس 2026' },
  { id: 'ADM-MTG-KMFDMH', title: 'اجتماع مع عبدالرحمن | زيارات ميدانية', date: '2026-04-01', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-PKRFBT', title: 'مجلس محمد بن حمد - محمية وادي الوريعة الوطنية إرث طبيعي ومسؤولية مجتمعية', date: '2026-04-02', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-PTOT4K', title: 'جولة في المسارات مع مكتب ولي العهد', date: '2026-04-04', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-CQO3KV', title: 'اجتماع في ريبال', date: '2026-04-06', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-L4YV5A', title: 'جولة في المسارات مع الفريق', date: '2026-04-07', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-YZIQFK', title: 'اجتماع اعتماد الموازنة ( في المالية ) | اجتماع مع شركة تطوير المغامرات ( Online )', date: '2026-04-08', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-J17TCY', title: 'اجتماع مع ريبال ( تطوبر حديقة الفجيرة للمغامرات ) | اجتماع مع Warrior مع ادارة ريبال', date: '2026-04-09', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-8V8094', title: 'اجتماع مع ادارة كولومبيا', date: '2026-04-13', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-HKGNMS', title: 'اجتماع مع قسم الاستراتيجية و المستشار محمد بركات ( مؤشرات الأداء )', date: '2026-04-14', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-UJEZQC', title: 'جولات ميدانية مع المهندس انتوني في مواقع التخييمفي المسارات وموقع سقوط الطائرة (ضدنا )', date: '2026-04-15', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-NQT3OR', title: 'اجتماع مع الثقافة و الاعلام (تصوير القطاع السياحي ) | اجتماع مع الدكتورة (مشروع التاريخ الثقافي والاركيولوجي في الامارات ) مع مكتب دعم صنع القرار', date: '2026-04-16', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-VJ1HBZ', title: 'مجلس محمد بن حمد - الأمن السيبراني | اجتماع مع المكتب الاعلامي في الديوان', date: '2026-04-20', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-IQVJ69', title: 'اجتماع مع اللجنة الوطنية للمغامرات ( في الوزارة ، دبي )', date: '2026-04-27', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-TOIJMY', title: 'اجتماع المبادرات الثقافية - الطيف مول', date: '2026-04-28', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-NWIJE6', title: 'اجتماع مع جميع الموظفين ( العمليات ) - اجتماع مع الدكتور أحمد حمدان ( بخصوص الموازنة ) | اجتماع مع الأمم المتحدة للسياحة ( مؤتمر الرياضة العالمي ) - اجتماع مع سمو ولي العهد ( بخصوص عين غمور )', date: '2026-04-29', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-5MYCJX', title: 'اجتماع مع المهندس انتوني', date: '2026-04-30', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر أبريل 2026' },
  { id: 'ADM-MTG-KA8G1K', title: 'ورشة مع مكتب ولي العهد', date: '2026-05-01', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مايو 2026' },
  { id: 'ADM-MTG-O15G9F', title: 'اجتماع مع سياحة رأس الخيمة ( مرجان) بخصوص تطوير المسارات', date: '2026-05-03', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مايو 2026' },
  { id: 'ADM-MTG-2634J2', title: 'تقييم آداء', date: '2026-05-06', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مايو 2026' },
  { id: 'ADM-MTG-UJJ2HU', title: 'ورشة مع GIS | اجتماع مع مدير المكتب الخاص - اجتماع مع  Arabian Warrior', date: '2026-05-07', time: '', location: '', organizer: "Director's Office", participants: [], agenda: '', attachments: [], status: 'Scheduled', attendance: [], reminderSent: false, notes: 'شهر مايو 2026' },
{
  "id": "ADM-MTG-KM2ZE5",
  "title": "محاضر التنسيق و التعاون",
  "date": "2026-01-15",
  "time": "",
  "location": "",
  "organizer": "القيادة العامة للدفاع المدني",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر الدفاع المدني.pdf",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محاضر خارجية\\محضر الدفاع المدني.pdf"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "محاضر التنسيق و التعاون"
},
{
  "id": "ADM-MTG-70T4X4",
  "title": "اجتماع مع الموظفة عائشة الكندي",
  "date": "2026-01-06",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر الاجتماع مع عائشة الكندي.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر الاجتماع مع عائشة الكندي.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مع الموظفة عائشة الكندي"
},
{
  "id": "ADM-MTG-L3CO5C",
  "title": "اجتماع مناقشة تقييم الأداء للموظفين",
  "date": "2026-01-08",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر الاجتماع مناقشة الاداء.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر الاجتماع مناقشة الاداء.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة تقييم الأداء للموظفين"
},
{
  "id": "ADM-MTG-T5BBCA",
  "title": "اجتماع مناقشة خطط 20265",
  "date": "2026-01-08",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "مناقشة خطط 2026.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\مناقشة خطط 2026.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة خطط 20265"
},
{
  "id": "ADM-MTG-HGJH7E",
  "title": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع المفتش سالم الظنحاني",
  "date": "2026-01-13",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع سالم.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع سالم.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع المفتش سالم الظنحاني"
},
{
  "id": "ADM-MTG-0YL5A3",
  "title": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع المفتش احمد متين",
  "date": "2026-01-13",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع احمد.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع احمد.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع المفتش احمد متين"
},
{
  "id": "ADM-MTG-UTZCR5",
  "title": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع المفتش مارك انتوني",
  "date": "2026-01-13",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع مارك - Copy.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع مارك - Copy.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع المفتش مارك انتوني"
},
{
  "id": "ADM-MTG-DHZ7TC",
  "title": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع مسؤول المفتشين مصطفى أحمد",
  "date": "2026-01-13",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع مصطفى- Copy.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع مصطفى- Copy.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة خطة الاهداف الفردية 2025 مع مسؤول المفتشين مصطفى أحمد"
},
{
  "id": "ADM-MTG-8BIDNS",
  "title": "اجتماع مناقشة خطة الاهداف الفردية 2025 و 2026 مع بينة اليماحي",
  "date": "2026-01-13",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع بينه Copy - Copy.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع بينه Copy - Copy.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة خطة الاهداف الفردية 2025 و 2026 مع بينة اليماحي"
},
{
  "id": "ADM-MTG-8A5UYK",
  "title": "اجتماع مناقشة تقييم الشركات",
  "date": "2026-01-15",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "اجتماع مناقشة تقييم الشركات.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\اجتماع مناقشة تقييم الشركات.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة تقييم الشركات"
},
{
  "id": "ADM-MTG-R2D3T2",
  "title": "الاجتماع الأول مع المستشار محمد بركات",
  "date": "2026-01-17",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع مع المستشار محمد 1.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع مع المستشار محمد 1.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "الاجتماع الأول مع المستشار محمد بركات"
},
{
  "id": "ADM-MTG-AHVVB8",
  "title": "اجتماع مناقشة ميثاق المشاريع",
  "date": "2026-01-27",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع مناقشة ميثاق المشاريع.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع مناقشة ميثاق المشاريع.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة ميثاق المشاريع"
},
{
  "id": "ADM-MTG-LCIK8F",
  "title": "مشروع مناطق التخييم - عبدالرحمن العودة",
  "date": "2026-02-05",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر الاجتماع مشروع مناطق التخييم.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر الاجتماع مشروع مناطق التخييم.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "مشروع مناطق التخييم - عبدالرحمن العودة"
},
{
  "id": "ADM-MTG-WSVEN5",
  "title": "اجتماع مع قسم المالية - مناقشة توزيع المهام",
  "date": "2026-02-10",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع توزيع مهام المالية.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع توزيع مهام المالية.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مع قسم المالية - مناقشة توزيع المهام"
},
{
  "id": "ADM-MTG-CN40V6",
  "title": "نقل الموظف / عبدالباسط من قسم المالية الى قسم الفعاليات والتسويق",
  "date": "2026-02-18",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع نقل عبدالباسط الى قسم الفعاليات.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع نقل عبدالباسط الى قسم الفعاليات.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "نقل الموظف / عبدالباسط من قسم المالية الى قسم الفعاليات والتسويق"
},
{
  "id": "ADM-MTG-TZ0R42",
  "title": "اجتماع مع بينة اليماحي",
  "date": "2026-03-24",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "اجتماع مع بينة مارس.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\اجتماع مع بينة مارس.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مع بينة اليماحي"
},
{
  "id": "ADM-MTG-9G57WL",
  "title": "اجتماع حليمة الكعبي و المستشار محمد بركات + اجتماع مع حليمة الكندي",
  "date": "2026-03-25",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "اجتماع مع الموارد البشرية و المستشار.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\اجتماع مع الموارد البشرية و المستشار.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع حليمة الكعبي و المستشار محمد بركات + اجتماع مع حليمة الكندي"
},
{
  "id": "ADM-MTG-NXGQ2O",
  "title": "اجتماع مناقشة مؤشرات الأداء",
  "date": "2026-04-14",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع مناقشة مؤشرات الأداء.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع مناقشة مؤشرات الأداء.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة مؤشرات الأداء"
},
{
  "id": "ADM-MTG-LCSCN4",
  "title": "اجتماع مناقشة الموازنة ل 2026 مع رؤساء الأقسام ومدراء المشاريع",
  "date": "2026-04-21",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "مناقشة الموازنة مع رؤساء الاقسام ومدراء المشاريع.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\مناقشة الموازنة مع رؤساء الاقسام ومدراء المشاريع.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "اجتماع مناقشة الموازنة ل 2026 مع رؤساء الأقسام ومدراء المشاريع"
},
{
  "id": "ADM-MTG-RMS49P",
  "title": "مناقشة تحليل العمليات وتحديد الفجوات",
  "date": "2026-04-29",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماع مناقشة نحليل العمليات وتحديد الفجوات  scan.pdf",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محضر اجتماع مناقشة نحليل العمليات وتحديد الفجوات  scan.pdf"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "مناقشة تحليل العمليات وتحديد الفجوات"
},
{
  "id": "ADM-MTG-VAOK8Q",
  "title": "مناقشة التحديات الخاصة بالانشطة الرياضية والمغامرات الخارجية (تسلق الجبال )",
  "date": "2026-05-12",
  "time": "",
  "location": "",
  "organizer": "القيادة العامة لشرطة الفجيرة",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "محضر اجتماعات -القيادة العامة.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\محاضر خارجية\\محضر اجتماعات -القيادة العامة.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "مناقشة التحديات الخاصة بالانشطة الرياضية والمغامرات الخارجية (تسلق الجبال )"
},
{
  "id": "ADM-MTG-CGNOV5",
  "title": "مناقشة المشروعات والمستجدات المتعلقة بها",
  "date": "2026-05-18",
  "time": "",
  "location": "",
  "organizer": "مركز الفجيرة للمغامرات",
  "participants": [],
  "agenda": "",
  "attachments": [
    {
      "name": "مناقشة المشروعات و المستجدات محضر اجتماع.docx",
      "type": "application/pdf",
      "size": 0,
      "url": "C:\\Users\\mozoun\\OneDrive - Fujairah Government\\Desktop\\2026\\محضر الإجتماعات\\مناقشة المشروعات و المستجدات محضر اجتماع.docx"
    }
  ],
  "status": "Completed",
  "minutes": "الرجاء مراجعة المرفق",
  "attendance": [],
  "reminderSent": false,
  "notes": "مناقشة المشروعات والمستجدات المتعلقة بها"
}
];
export const INITIAL_DOCUMENTS: AdminDocument[] = [];
export const INITIAL_ADMIN_TASKS: AdminTask[] = [];
export const INITIAL_ADMIN_NOTIFS: AdminNotification[] = [];
export const ADMIN_STAFF: { name: string; role: string; email: string; avatar: string; color: string }[] = [];

export const ORG_DEPARTMENTS = [
  'Administration', 'HR', 'Finance', 'IT', 'Marketing', 'Rangers',
  'Training', 'Permits', 'Projects', 'Assets', 'Strategy', 'Management',
];

export const LETTER_TYPES = ['Internal', 'External'] as const;
export const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Urgent'] as const;

export function generateLetterNo(direction: 'Outgoing' | 'Incoming'): string {
  const prefix = direction === 'Outgoing' ? 'FAC/LTR/2026' : 'IN/2026';
  const seq = String(Math.floor(Math.random() * 900) + 100);
  return `${prefix}/${seq}`;
}
