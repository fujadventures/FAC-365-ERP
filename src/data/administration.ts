import type { AdminLetter, AdminMeeting, AdminDocument, AdminTask, AdminNotification } from '@/types';

export const INITIAL_LETTERS: AdminLetter[] = [];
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
