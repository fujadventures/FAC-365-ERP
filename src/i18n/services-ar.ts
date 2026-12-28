/**
 * Arabic for the shared page template (PageV2) and for the Services department.
 * Services words are used only on Services pages: short words such as "Fine",
 * "Free" or "Post" mean something else in other departments.
 */

/** Words of the page template and the Services menu: the same everywhere. */
export const TEMPLATE_AR: Record<string, string> = {
  'Permits & Licences': 'التصاريح والرخص', 'Inspections & Violations': 'التفتيش والمخالفات', 'Tourism Operators': 'المشغّلون السياحيون', 'Guide Licences': 'رخص المرشدين',
  'Fees & Payments': 'الرسوم والمدفوعات', 'Government Requests': 'الطلبات الحكومية', 'Complaints & Feedback': 'الشكاوى والملاحظات', 'Service Performance': 'أداء الخدمات',
  'Daily work': 'العمل اليومي', 'Manage': 'المتابعة', 'Tools': 'الأدوات', 'Ask AI': 'اسأل AI', 'Find a page…': 'ابحث عن صفحة…', 'Official KPIs': 'المؤشرات الرسمية',
  'Customise': 'تخصيص', 'Refreshing…': 'جارٍ التحديث…', 'Choose columns': 'اختر الأعمدة', 'Columns shown:': 'الأعمدة الظاهرة:', 'Last month': 'الشهر الماضي', 'This quarter': 'هذا الربع', 'All time': 'كل الفترات', 'All years': 'كل السنوات',
  'Show as': 'طريقة العرض', 'From date': 'من تاريخ', 'To date': 'إلى تاريخ', 'Reset all': 'إعادة ضبط الكل', 'Apply this saved view': 'طبّق طريقة العرض المحفوظة', 'Name this view': 'سمِّ طريقة العرض',
  'Name for the saved view': 'اسم طريقة العرض المحفوظة', 'Save view': 'احفظ طريقة العرض', 'Selected rows': 'الصفوف المحددة', 'Clear selection': 'ألغِ التحديد', 'Loading records…': 'جارٍ تحميل السجلات…',
  'Select every row on this page': 'حدّد كل صفوف هذه الصفحة', 'Sort': 'ترتيب', 'Download PDF': 'نزّل PDF', 'No records yet': 'لا توجد سجلات بعد', 'New records appear here as soon as they are saved.': 'تظهر السجلات الجديدة هنا فور حفظها.',
  'Showing 0': 'عرض 0', 'Nothing here': 'لا شيء هنا', 'Rows per page': 'عدد الصفوف في الصفحة', 'Previous page': 'الصفحة السابقة', 'Next page': 'الصفحة التالية', 'Comments': 'التعليقات', 'More details': 'تفاصيل إضافية',
  'No documents yet.': 'لا توجد مستندات بعد.', 'Adding…': 'جارٍ الإضافة…', 'No history yet.': 'لا يوجد سجل بعد.', 'Write a comment… use @ to mention': 'اكتب تعليقًا… استخدم @ للإشارة إلى شخص',
  'This field is required': 'هذا الحقل مطلوب', 'Save as draft': 'احفظ كمسودة', 'Saved as draft': 'حُفظت المسودة', 'Saving…': 'جارٍ الحفظ…', 'Undo': 'تراجع', 'Restored': 'تمت الاستعادة', 'Saved': 'تم الحفظ',
  'Select…': 'اختر…', 'Add another…': 'أضف خيارًا آخر…', 'Drop files or': 'أفلت الملفات هنا أو', 'browse': 'تصفّح', 'Data reloaded from the server': 'أُعيد تحميل البيانات من الخادم',
  'PDF report downloaded': 'تم تنزيل تقرير PDF', 'Excel file downloaded': 'تم تنزيل ملف Excel', 'PDF downloaded': 'تم تنزيل PDF', 'The file could not be created. Please try again.': 'تعذّر إنشاء الملف. حاول مرة أخرى.',
  'This could not be saved. Please try again.': 'تعذّر الحفظ. حاول مرة أخرى.', 'Could not load this page.': 'تعذّر تحميل هذه الصفحة.', 'This list has no dates to filter on': 'لا توجد في هذه القائمة تواريخ للتصفية',
  'Tick rows to export only those rows. Excel and PDF at the top export the whole list.': 'حدّد صفوفًا لتصديرها وحدها. زرّا Excel وPDF في الأعلى يصدّران القائمة كاملة.',
  'This record will be removed from the list. You can undo for 8 seconds.': 'سيُحذف هذا السجل من القائمة. يمكنك التراجع خلال 8 ثوانٍ.', 'These records will be removed from the list. You can undo for 8 seconds.': 'ستُحذف هذه السجلات من القائمة. يمكنك التراجع خلال 8 ثوانٍ.',
  'This record': 'سيُحذف هذا السجل من القائمة.', 'These records': 'ستُحذف هذه السجلات من القائمة.', 'will be removed from the list. You can undo for 8 seconds.': 'يمكنك التراجع خلال 8 ثوانٍ.', 'After you submit:': 'بعد التقديم:',
  '· up to 10 MB': '· حتى 10 ميغابايت', 'Comment posted': 'نُشر التعليق', 'Document added': 'أُضيف المستند',
};

/** Words of the nine Services pages. */
export const SERVICES_AR: Record<string, string> = {
  // General
  'Ref': 'المرجع', 'None': 'لا يوجد', 'None yet': 'لا يوجد بعد', 'None open': 'لا يوجد مفتوح', 'Nothing open': 'لا شيء مفتوح', 'Not recorded': 'غير مسجَّل', 'Nothing recorded yet': 'لم يُسجَّل شيء بعد', 'Site': 'الموقع', 'Sites': 'المواقع',
  'All sites': 'كل المواقع', 'Sites (put a comma between two)': 'المواقع (ضع فاصلة بين كل موقعين)', 'Kind': 'النوع', 'Photos': 'الصور', 'Photo': 'الصورة', 'Person': 'الشخص', 'Outcome': 'النتيجة', 'Link': 'اربط', 'Start': 'ابدأ', 'Send': 'أرسل',
  'Post': 'انشر', 'Comment': 'تعليق', 'Note': 'ملاحظة', 'New': 'جديد', 'Done': 'منجز', 'Never': 'أبدًا', 'Nobody': 'لا أحد', 'No owner': 'بلا مسؤول', 'Plan': 'خطّط', 'Fix': 'المعالجة', 'Fixed': 'تمت المعالجة', 'Not fixed': 'لم تُعالَج',
  'Services Manager': 'مدير الخدمات', 'General Manager': 'المدير العام', 'Department head': 'رئيس القسم', 'Finance review': 'مراجعة المالية', 'GM approval': 'اعتماد المدير العام', 'Print window opened': 'فُتحت نافذة الطباعة',
  'More documents': 'مستندات إضافية', 'Supporting documents': 'المستندات الداعمة', 'Asked by': 'طلبه', 'Received': 'مستلَم', 'Requested': 'مطلوب', 'Sent': 'مُرسَل', 'Not sent yet': 'لم يُرسَل بعد', 'None sent': 'لم يُرسَل شيء', 'Waiting for you': 'بانتظارك',
  'Return for changes': 'أعِد للتعديل', 'Send for approval': 'أرسل للاعتماد', 'Send again': 'أرسل مرة أخرى', 'Waiting approval': 'بانتظار الاعتماد', 'Not needed': 'غير مطلوب', 'Way of payment': 'طريقة الدفع', 'Cash': 'نقدًا', 'Bank transfer': 'تحويل بنكي', 'Cheque': 'شيك', 'Online': 'عبر الإنترنت',
  'OK': 'سليم', 'Problem': 'مشكلة', 'Not applicable': 'لا ينطبق', 'Minor': 'بسيطة', 'Serious': 'جسيمة', 'VAT': 'ضريبة القيمة المضافة', 'VAT treatment': 'المعاملة الضريبية', 'Standard 5%': 'النسبة الأساسية 5%', 'Zero rated': 'نسبة الصفر', 'Exempt': 'معفى', 'Outside VAT': 'خارج نطاق الضريبة',

  // Permits
  'Permits': 'التصاريح', 'Permit': 'التصريح', 'Permits and licences': 'التصاريح والرخص', 'Permit no.': 'رقم التصريح', 'Permit number': 'رقم التصريح', 'Holder': 'صاحب التصريح', 'Expires': 'ينتهي في', 'Valid from': 'ساري من', 'Fee': 'الرسم', 'No fee': 'بلا رسوم',
  'Services · every permit and licence from application to certificate, including events by others on FAC sites and renewals': 'الخدمات · كل تصريح ورخصة من الطلب إلى الشهادة، بما في ذلك فعاليات الجهات الأخرى في مواقع المركز والتجديدات',
  'A permit is issued only after review, approval and payment. Its certificate has a QR code that shows the live status, so rangers can scan it on site.': 'لا يصدر التصريح إلا بعد المراجعة والاعتماد والدفع. تحمل شهادته رمز QR يعرض حالته الحالية ليتمكن الحرّاس من مسحه في الموقع.',
  'No permit yet. Start with New permit.': 'لا توجد تصاريح بعد. ابدأ من «تصريح جديد».', 'Active permits': 'التصاريح السارية', 'None issued': 'لم يصدر شيء', 'Waiting review': 'بانتظار المراجعة', 'Waiting payment': 'بانتظار الدفع', 'Renewals due · 60 days': 'تجديدات مستحقة · 60 يومًا',
  'Notices sent': 'أُرسلت الإشعارات', 'Expired, still working?': 'منتهٍ وما زال يعمل؟', 'Send inspector': 'أرسل مفتشًا', 'Issued on time': 'صدر في الموعد', 'None issued this year': 'لم يصدر شيء هذا العام',
  'Applied': 'مُقدَّم', 'Under review': 'قيد المراجعة', 'Renewal due': 'يحين تجديده', 'Suspended': 'موقوف', 'Renewed': 'مُجدَّد', 'Document check': 'تدقيق المستندات', 'Invoice paid': 'سداد الفاتورة', 'Renewal': 'التجديد',
  'Expiry calendar': 'تقويم الانتهاء', 'Grace period': 'فترة السماح', 'After the last day': 'بعد اليوم الأخير', 'New permit': 'تصريح جديد', 'Applicant': 'مقدّم الطلب', 'Submit application': 'قدّم الطلب', 'Edit permit': 'عدّل التصريح', 'Permit deleted': 'حُذف التصريح',
  'A permit that was checked stays in the register.': 'التصريح الذي جرى تدقيقه يبقى في السجل.', 'The certificate is ready after the permit is issued.': 'تكون الشهادة جاهزة بعد إصدار التصريح.', 'Check documents': 'دقّق المستندات', 'Documents seen': 'المستندات التي اطّلعت عليها',
  'Choose every document you have seen. If one is missing, close this and use Return for documents.': 'اختر كل مستند اطّلعت عليه. إذا نقص مستند فأغلق هذه النافذة واستخدم «أعِد لاستكمال المستندات».', 'Documents are complete': 'المستندات مكتملة',
  'Approve permit': 'اعتمد التصريح', 'Enter 0 when this permit has no fee. It is then issued at once.': 'أدخل 0 إذا كان التصريح بلا رسوم، فيصدر فورًا.', 'Fee before VAT (AED)': 'الرسم قبل الضريبة (درهم)', 'Return for documents': 'أعِد لاستكمال المستندات', 'Reject permit': 'ارفض التصريح',
  'Issue invoice': 'أصدر الفاتورة', 'Issue permit': 'أصدر التصريح', 'Certificate': 'الشهادة', 'Send renewal notice': 'أرسل إشعار التجديد', 'Renew': 'جدّد', 'Renew permit': 'جدّد التصريح', 'Submit renewal': 'قدّم التجديد',
  'The company stays the same. The renewal has its own document check, approval and invoice.': 'تبقى الشركة كما هي. وللتجديد تدقيق مستندات واعتماد وفاتورة خاصة به.', 'Plan a check': 'خطّط لزيارة تفتيش', 'Suspend': 'أوقف', 'Suspend permit': 'أوقف التصريح', 'End suspension': 'أنهِ الإيقاف',
  'The certificate shows it at once.': 'يظهر ذلك في الشهادة فورًا.', 'No list for this type': 'لا توجد قائمة لهذا النوع', 'Not asked for yet': 'لم تُطلب بعد', 'Renewal notices': 'إشعارات التجديد', 'Suspended because': 'سبب الإيقاف', 'Rejected because': 'سبب الرفض', 'Renews': 'يجدّد', 'Renewed by': 'جُدّد بموجب',
  'Contact person': 'الشخص المسؤول', 'Trade licence no.': 'رقم الرخصة التجارية', 'Short description, for example the event name': 'وصف مختصر، مثل اسم الفعالية', 'Documents (every page)': 'المستندات (كل الصفحات)',
  'Fee schedule': 'جدول الرسوم', 'Save fee': 'احفظ الرسم', 'Category (leave empty for all)': 'الفئة (اتركها فارغة للكل)', 'Documents to ask for, one per line (for all categories of this type)': 'المستندات المطلوبة، مستند في كل سطر (لكل فئات هذا النوع)', 'No fee is saved yet.': 'لم يُحفظ أي رسم بعد.',
  'The certificate could not be made. Please try again.': 'تعذّر إنشاء الشهادة. حاول مرة أخرى.', 'Certificate downloaded': 'تم تنزيل الشهادة',
  'No phone can open this ERP by its present address, so the paper has no QR code yet. The Training Manager can save the web address in Training settings.': 'لا يمكن لأي هاتف فتح النظام بعنوانه الحالي، لذلك لا يحمل المستند رمز QR بعد. يستطيع مدير التدريب حفظ عنوان الويب في إعدادات التدريب.',
  'Tour operator': 'مشغّل رحلات', 'Camping': 'تخييم', 'Diving': 'غوص', 'Filming': 'تصوير', 'Event on site': 'فعالية في الموقع',
  'Trade licence': 'الرخصة التجارية', 'Insurance': 'التأمين', 'Guide certificates': 'شهادات المرشدين', 'Safety plan': 'خطة السلامة', 'Diving centre certificate': 'شهادة مركز الغوص', 'Filming plan': 'خطة التصوير', 'Event plan': 'خطة الفعالية', 'Site map': 'خريطة الموقع',

  // Guides
  'Guide licences': 'رخص المرشدين', 'Services · licensed guides with languages, first aid, training hours and renewal; a licence pauses by itself if first aid expires': 'الخدمات · المرشدون المرخّصون مع اللغات والإسعافات الأولية وساعات التدريب والتجديد؛ وتتوقف الرخصة تلقائيًا إذا انتهت شهادة الإسعافات الأولية',
  'Guide': 'المرشد', 'No guide yet. Start with Register guide.': 'لا يوجد مرشدون بعد. ابدأ من «سجّل مرشدًا».', 'Licensed': 'مرخَّص', 'Languages': 'اللغات', 'Licence no.': 'رقم الرخصة', 'First aid': 'الإسعافات الأولية', 'First aid level': 'مستوى الإسعافات الأولية', 'First aid expiry': 'انتهاء شهادة الإسعافات الأولية',
  'Licence expires': 'انتهاء الرخصة', 'Licensed guides': 'المرشدون المرخّصون', 'Renewal due · 60 days': 'يحين تجديدها · 60 يومًا', 'Renew before the last day': 'جدّد قبل اليوم الأخير', 'See the reason in each': 'السبب مذكور في كل سجل', 'None recorded': 'لم يُسجَّل شيء', 'Training hours (avg)': 'ساعات التدريب (المتوسط)',
  'Applications': 'الطلبات المقدَّمة', 'Checks': 'التدقيق', 'Guide card with QR': 'بطاقة المرشد مع رمز QR', 'No guide is licensed yet.': 'لا يوجد مرشد مرخّص بعد.', 'Print card': 'اطبع البطاقة', 'Card': 'البطاقة', 'Choose the guide.': 'اختر المرشد.', 'Register guide': 'سجّل مرشدًا',
  'First aid certificate': 'شهادة الإسعافات الأولية', 'Emirates ID': 'الهوية الإماراتية', 'Edit guide': 'عدّل بيانات المرشد', 'Sites allowed': 'المواقع المسموح بها', 'Guide deleted': 'حُذف المرشد', 'A licensed guide stays in the register.': 'المرشد المرخّص يبقى في السجل.',
  'Approve guide licence': 'اعتمد رخصة المرشد', 'Check the first aid certificate, the Emirates ID and the photo in Documents first.': 'راجِع أولًا شهادة الإسعافات الأولية والهوية الإماراتية والصورة في «المستندات».', 'Licence valid until': 'الرخصة سارية حتى', 'Reject guide': 'ارفض المرشد',
  'New first aid certificate': 'شهادة إسعافات أولية جديدة', 'Save certificate': 'احفظ الشهادة', 'Renew licence': 'جدّد الرخصة', 'Add training hours': 'أضف ساعات تدريب', 'Save hours': 'احفظ الساعات', 'Suspend guide': 'أوقف المرشد', 'Why suspended': 'سبب الإيقاف', 'Training hours this year': 'ساعات التدريب هذا العام',
  'Suspended by the manager': 'أوقفه المدير', 'First aid certificate is not recorded': 'شهادة الإسعافات الأولية غير مسجَّلة', 'First aid certificate has ended': 'انتهت شهادة الإسعافات الأولية', 'The licence has ended': 'انتهت الرخصة',
  'Arabic': 'العربية', 'English': 'الإنجليزية', 'Hindi': 'الهندية', 'Malayalam': 'المالايالامية', 'Urdu': 'الأردية', 'Bengali': 'البنغالية', 'Tagalog': 'التاغالوغية', 'Russian': 'الروسية', 'French': 'الفرنسية', 'German': 'الألمانية', 'Spanish': 'الإسبانية', 'Italian': 'الإيطالية', 'Chinese': 'الصينية',

  // Inspections
  'Inspections and violations': 'التفتيش والمخالفات', 'Services · site checks of permit holders with a checklist, photos as evidence, warnings, fines and suspensions': 'الخدمات · تفتيش أصحاب التصاريح في المواقع بقائمة تحقق وصور كأدلة، مع الإنذارات والغرامات والإيقاف',
  'No site check yet. Start with Plan inspection.': 'لا يوجد تفتيش بعد. ابدأ من «خطّط لتفتيش».', 'Fines on sites are recorded once, in the Destinations fines table, and linked here. Two serious violations within 12 months start a suspension review.': 'تُسجَّل غرامات المواقع مرة واحدة في جدول غرامات الوجهات وتُربط هنا. ومخالفتان جسيمتان خلال 12 شهرًا تفتحان مراجعة إيقاف.',
  'Follow-up due': 'متابعة مستحقة', 'Follow-ups due': 'متابعات مستحقة', 'Scheduled': 'مجدوَل', 'On site': 'في الموقع', 'Result': 'النتيجة', 'Follow-up': 'المتابعة', 'Fine': 'الغرامة', 'Confirmed': 'مؤكَّد', 'Checklist': 'قائمة التحقق', 'Passed': 'ناجح', 'Failed': 'غير ناجح', 'Partial': 'جزئي', 'All good': 'كل شيء سليم',
  'None planned': 'لا شيء مخطَّط', 'Passed first time': 'نجح من المرة الأولى', 'No result yet': 'لا نتيجة بعد', 'Suspension reviews': 'مراجعات الإيقاف', 'Checked from a risk list': 'اختيرت من قائمة المخاطر', 'Not only random': 'ليست عشوائية فقط', 'The manager decides if the permit is suspended': 'يقرّر المدير إيقاف التصريح من عدمه', 'Keep valid': 'أبقِه ساريًا',
  'Holders with the most reasons for a visit are at the top of the list.': 'أصحاب التصاريح الأكثر حاجة إلى زيارة في أعلى القائمة.', 'No special reason. A normal check.': 'لا سبب خاصًا. تفتيش اعتيادي.', 'Offence': 'المخالفة', 'Person or company': 'الشخص أو الشركة', 'ID or trade licence no.': 'رقم الهوية أو الرخصة التجارية',
  'Inspector route for the day': 'مسار المفتش لليوم', 'Print route': 'اطبع المسار', 'Route': 'المسار', 'This inspector has no site check or follow-up on that day.': 'لا يوجد لهذا المفتش تفتيش أو متابعة في ذلك اليوم.', 'Check': 'التفتيش', 'Plan inspection': 'خطّط لتفتيش', 'Edit inspection': 'عدّل التفتيش', 'Inspection deleted': 'حُذف التفتيش',
  'A check with a result stays in the register.': 'التفتيش الذي له نتيجة يبقى في السجل.', 'Record result': 'سجّل النتيجة', 'Save result': 'احفظ النتيجة', 'If one point is a problem, add a photo, a note and a follow-up date.': 'إذا كانت إحدى النقاط مشكلة فأضف صورة وملاحظة وتاريخ متابعة.', 'What was found': 'ما الذي وُجد', 'Follow-up date': 'تاريخ المتابعة',
  'Record follow-up': 'سجّل المتابعة', 'Save follow-up': 'احفظ المتابعة', 'Is the problem fixed?': 'هل عولجت المشكلة؟', 'What you saw': 'ما الذي شاهدته', 'Next follow-up date, if not fixed': 'تاريخ المتابعة التالية إذا لم تُعالَج', 'Issue warning': 'أصدر إنذارًا', 'Issue fine': 'أصدر غرامة',
  'The fine goes to Destinations, Fines. A second person there confirms it before the invoice.': 'تُحال الغرامة إلى الوجهات، قسم الغرامات، ويؤكّدها شخص ثانٍ هناك قبل الفاتورة.', 'Invoice the fine': 'أصدر فاتورة الغرامة', 'Ask Finance': 'اطلب من المالية', 'Finance gets a draft invoice in Receivables.': 'تصل إلى المالية مسودة فاتورة في الذمم المدينة.',
  'Start suspension review': 'ابدأ مراجعة إيقاف', 'Start review': 'ابدأ المراجعة', 'Why this holder': 'سبب اختيار صاحب التصريح', 'Normal check': 'تفتيش اعتيادي', 'Checked': 'جرى التفتيش', 'Evidence': 'الأدلة',
  'Permit has expired': 'انتهى التصريح', 'Permit is suspended': 'التصريح موقوف', 'Failed the last check': 'لم ينجح في آخر تفتيش', 'Papers have ended or end soon': 'مستندات منتهية أو تنتهي قريبًا', 'Never checked': 'لم يُفتَّش من قبل', 'Not checked for a year': 'لم يُفتَّش منذ سنة',
  'Guided group': 'مجموعة مع مرشد', 'Permit is shown': 'التصريح معروض', 'Diving leaders hold a valid certificate': 'قادة الغوص يحملون شهادة سارية', 'Oxygen and first aid kit are on board': 'الأكسجين وحقيبة الإسعافات على متن القارب', 'Group size is within the permit': 'عدد المجموعة ضمن حدود التصريح', 'Surface marker is used': 'تُستخدم عوامة السطح', 'Guests are briefed and listed': 'جرى إرشاد الضيوف وتسجيل أسمائهم',
  'Camp is inside the permitted area': 'المخيم داخل المنطقة المسموح بها', 'Fire point is safe and allowed': 'موقد النار آمن ومسموح به', 'Documents for this type:': 'مستندات هذا النوع:', 'Waste is collected': 'النفايات مجموعة', 'First aid kit is on site': 'حقيبة الإسعافات في الموقع', 'Toilets are arranged': 'دورات المياه متوفرة', 'Guide holds a valid licence': 'المرشد يحمل رخصة سارية', 'First aid kit is carried': 'حقيبة الإسعافات محمولة مع المجموعة',
  'Guests have water and suitable shoes': 'لدى الضيوف ماء وأحذية مناسبة', 'Group stays on the trail': 'المجموعة ملتزمة بالمسار', 'Crew stays in the permitted area': 'الفريق ملتزم بالمنطقة المسموح بها', 'Drone approval is held, if a drone is used': 'توجد موافقة على الطائرة المسيّرة إن استُخدمت', 'No damage to rocks or plants': 'لا ضرر بالصخور أو النباتات',
  'First aid and ambulance plan is in place': 'خطة الإسعاف وسيارة الإسعاف جاهزة', 'Entry and exit are controlled': 'الدخول والخروج منظَّمان', 'Number of guests is within the permit': 'عدد الضيوف ضمن حدود التصريح', 'Event stays in the permitted area': 'الفعالية ضمن المنطقة المسموح بها',

  // Fees
  'Fees and payments': 'الرسوم والمدفوعات', 'Services · permit fees and fines, paid online in one go; every invoice is a customer invoice in Finance': 'الخدمات · رسوم التصاريح والغرامات تُدفع عبر الإنترنت دفعة واحدة؛ وكل فاتورة هي فاتورة متعامل في المالية', 'With Finance': 'لدى المالية', 'Part paid': 'مدفوع جزئيًا', 'Refunded': 'مُسترَد', 'Draft in Finance': 'مسودة في المالية',
  'No invoice yet. Issue invoice on an approved permit starts one.': 'لا توجد فواتير بعد. تبدأ الفاتورة من «أصدر الفاتورة» في تصريح معتمد.', 'Invoice no.': 'رقم الفاتورة', 'Payer': 'الدافع', 'For': 'مقابل', 'Paid by': 'طريقة السداد', 'Paid online': 'المدفوع عبر الإنترنت', 'By card or online': 'بالبطاقة أو عبر الإنترنت', 'No payment yet': 'لا مدفوعات بعد',
  'Average days to pay': 'متوسط أيام السداد', 'From invoice to receipt': 'من الفاتورة إلى الإيصال', 'Refunds': 'المبالغ المستردة', 'Posted in Finance': 'رُحّل في المالية', 'Send reminder': 'أرسل تذكيرًا', 'Send to Finance': 'أرسل إلى المالية',
  'Finance checks the bank or the cash and records the receipt. The invoice then becomes Paid here.': 'تتحقق المالية من البنك أو النقد وتسجّل الإيصال، ثم تصبح الفاتورة مدفوعة هنا.', 'Payment reference': 'مرجع الدفع', 'Amount (AED)': 'المبلغ (درهم)', 'Payment day': 'يوم الدفع', 'Payment slip': 'إيصال الدفع', 'Refund': 'استرداد', 'Ask for a refund': 'اطلب استردادًا',
  'Finance decides and makes the credit note. A permit stops when its fee is refunded.': 'تقرّر المالية وتصدر الإشعار الدائن. ويتوقف التصريح عند استرداد رسمه.', 'Posted to Finance': 'رُحّل إلى المالية', 'Draft in Receivables. Finance sends it to the payer.': 'مسودة في الذمم المدينة. ترسلها المالية إلى الدافع.', 'Cancelled in Finance': 'أُلغيت في المالية', 'Posted when Finance records the receipt': 'يُرحَّل عندما تسجّل المالية الإيصال',
  'Fee rule': 'قاعدة الرسم', 'Fine from a site check, amount set in Destinations': 'غرامة من تفتيش موقع، حُدّد مبلغها في الوجهات', 'No rule saved. The fee was entered at approval.': 'لا توجد قاعدة محفوظة. أُدخل الرسم عند الاعتماد.', 'Fee before VAT': 'الرسم قبل الضريبة', 'Paid so far': 'المدفوع حتى الآن', 'Payment told to Finance': 'أُبلغت المالية بالدفع', 'Reminders': 'التذكيرات',

  // Government requests
  'Government requests': 'الطلبات الحكومية', 'Services · requests from government bodies, with owner, due date and the reply letter sent through Administration': 'الخدمات · طلبات الجهات الحكومية مع المسؤول وتاريخ الاستحقاق ورسالة الرد المرسلة عبر الإدارة', 'Waiting sign-off': 'بانتظار التوقيع', 'Answered': 'تم الرد', 'Authority': 'الجهة', 'Authorities': 'الجهات',
  'Incoming letter no.': 'رقم الرسالة الواردة', 'Data needed from': 'البيانات مطلوبة من', 'Data from': 'البيانات من', 'Letter in': 'تاريخ ورود الرسالة', 'No request yet. Start with Log request.': 'لا توجد طلبات بعد. ابدأ من «سجّل طلبًا».', 'Reply letter': 'رسالة الرد', 'Due this week': 'مستحق هذا الأسبوع', 'In 7 days': 'خلال 7 أيام', 'None in 7 days': 'لا شيء خلال 7 أيام',
  'Average days': 'متوسط الأيام', 'From letter in to answer': 'من ورود الرسالة إلى الرد', 'No answer yet': 'لا رد بعد', 'Reply drafted': 'أُعدّت مسودة الرد', 'Log request': 'سجّل طلبًا', 'Edit request': 'عدّل الطلب', 'Request deleted': 'حُذف الطلب', 'A request with a reply stays in the register.': 'الطلب الذي له رد يبقى في السجل.', 'Assign': 'كلّف',
  'Draft reply letter': 'أعدّ مسودة رسالة الرد', 'Make the draft': 'أنشئ المسودة', 'The letter opens as a draft in Administration, Outgoing. It is signed and sent there.': 'تُفتح الرسالة مسودةً في الإدارة، قسم الصادر، وتُوقَّع وتُرسَل من هناك.', 'Name of the person the letter goes to': 'اسم الشخص الموجَّهة إليه الرسالة', 'Mark answered': 'سجّل أنه تم الرد',
  'Use this only when the answer did not go as a letter from Administration.': 'استخدم هذا فقط إذا لم يُرسَل الرد رسالةً من الإدارة.', 'How was it answered?': 'كيف تم الرد؟', 'Letter outside the ERP': 'رسالة خارج النظام', 'Letter': 'رسالة', 'Meeting': 'اجتماع', 'Answer': 'الرد',
  'Municipality': 'البلدية', 'Police': 'الشرطة', 'Civil Defence': 'الدفاع المدني', 'Tourism': 'السياحة', 'Environment': 'البيئة', 'Ministry': 'الوزارة',

  // Complaints
  'Complaints and feedback': 'الشكاوى والملاحظات', 'Services · complaints, suggestions and compliments from every channel, with a reply deadline and the fix': 'الخدمات · الشكاوى والاقتراحات والإشادات من كل القنوات، مع موعد الرد والمعالجة', 'Feedback': 'الملاحظات', 'No feedback yet. Start with Log feedback.': 'لا توجد ملاحظات بعد. ابدأ من «سجّل ملاحظة».',
  'Complaints from the Marketing inbox (Google, TripAdvisor, social) arrive here as the same record, so there is one complaint, not two.': 'تصل شكاوى صندوق وارد التسويق (Google وTripAdvisor ووسائل التواصل) إلى هنا بالسجل نفسه، فتكون شكوى واحدة لا اثنتين.', 'Channel': 'القناة', 'Reply due': 'موعد الرد', 'Complaint': 'شكوى', 'Compliment': 'إشادة', 'Compliments': 'الإشادات',
  '% happy · 30 days': '% سعداء · 30 يومًا', 'Happiness meter': 'مؤشر السعادة', 'No reading in 30 days': 'لا قراءة خلال 30 يومًا', 'Happy faces · 30 days': 'الوجوه السعيدة · 30 يومًا', 'Happy faces': 'الوجوه السعيدة', 'Neutral faces': 'الوجوه المحايدة', 'Unhappy faces': 'الوجوه غير السعيدة', 'Late replies': 'ردود متأخرة', 'Target 95%': 'المستهدف 95%', 'Suggestions done': 'الاقتراحات المنفَّذة', 'None this year': 'لا شيء هذا العام',
  'Investigating': 'قيد التحقق', 'Investigation': 'التحقق', 'Replied': 'تم الرد', 'Reply sent': 'أُرسل الرد', 'Log feedback': 'سجّل ملاحظة', 'Edit feedback': 'عدّل الملاحظة', 'Feedback deleted': 'حُذفت الملاحظة', 'This came from the Marketing inbox and stays there.': 'وردت من صندوق وارد التسويق وتبقى هناك.', 'Feedback somebody worked on stays in the register.': 'الملاحظة التي بدأ العمل عليها تبقى في السجل.',
  'Reply': 'ردّ', 'Save reply': 'احفظ الرد', 'Send the answer on the same channel. The ERP keeps it and stops the reply clock.': 'أرسل الرد عبر القناة نفسها. يحفظه النظام ويوقف احتساب مدة الرد.', 'Investigate': 'تحقّق', 'Who looks into it?': 'من يتولى التحقق؟', 'First step': 'الخطوة الأولى', 'Link to operator or guide': 'اربط بمشغّل أو مرشد', 'Operator or guide': 'المشغّل أو المرشد', 'Operator': 'المشغّل',
  'Pass to staff': 'أبلغ الموظف', 'Pass on': 'أبلغ', 'The person gets the kind words as a notification.': 'يتلقى الموظف كلمات الإشادة في إشعار.', 'Not taken': 'لم يُؤخذ به', 'What was fixed': 'ما الذي عولج', 'Full text': 'النص الكامل', 'Came from': 'وردت من', 'Linked to': 'مرتبطة بـ', 'Looked into by': 'يتولى التحقق', 'Passed to': 'أُبلغ بها',
  'Enter how many people pressed each face. The share of happy faces of the last 30 days shows on this page and in Service Performance.': 'أدخل عدد من ضغطوا على كل وجه. تظهر نسبة الوجوه السعيدة في آخر 30 يومًا في هذه الصفحة وفي «أداء الخدمات».', 'No reading yet.': 'لا قراءة بعد.', 'Add reading': 'أضف قراءة', 'Add a reading': 'أضف قراءة', 'Save reading': 'احفظ القراءة', 'Delete a reading': 'احذف قراءة', 'Reading': 'القراءة', 'Reading deleted': 'حُذفت القراءة',
  'Website': 'الموقع الإلكتروني', 'Walk-in': 'حضور شخصي', 'Online portal': 'البوابة الإلكترونية', 'Front desk': 'مكتب الاستقبال',

  // Operators
  'Review': 'المراجعة', 'Tourism operators': 'المشغّلون السياحيون', 'Services · companies working on FAC sites, with their permits, guides, documents, compliance score and money owed': 'الخدمات · الشركات العاملة في مواقع المركز مع تصاريحها ومرشديها ومستنداتها ودرجة امتثالها والمبالغ المستحقة عليها', 'Operators': 'المشغّلون', 'No operator yet. Start with Add operator.': 'لا يوجد مشغّلون بعد. ابدأ من «أضف مشغّلًا».',
  'Compliance score = valid documents, inspection results and violations in the last 12 months. A blocked operator cannot apply for permits or book site slots.': 'درجة الامتثال = المستندات السارية ونتائج التفتيش والمخالفات في آخر 12 شهرًا. لا يمكن للمشغّل المحظور طلب تصاريح أو حجز مواعيد في المواقع.', 'Documents due': 'مستندات مستحقة', 'Valid': 'ساري', 'Licence expiry': 'انتهاء الرخصة', 'Insurance expiry': 'انتهاء التأمين', 'Licence until': 'الرخصة حتى', 'Insurance until': 'التأمين حتى',
  'Compliance': 'الامتثال', 'Last inspection': 'آخر تفتيش', 'Blocked': 'محظور', 'With an active permit': 'لديهم تصريح ساري', 'Licence and insurance': 'الرخصة والتأمين', 'Cannot book sites': 'لا يمكنهم حجز المواقع', 'Average compliance': 'متوسط الامتثال', 'Using the portal': 'يستخدمون البوابة', 'No portal yet': 'لا توجد بوابة بعد', 'No active permit': 'لا يوجد تصريح ساري',
  'Documents checked': 'دُقّقت المستندات', 'Registered': 'مسجَّل', 'Invite to portal': 'ادعُ إلى البوابة', 'The ERP has no portal for operators yet. Applications are entered by the Services team.': 'لا توجد في النظام بوابة للمشغّلين بعد. يُدخل فريق الخدمات الطلبات.', 'Add operator': 'أضف مشغّلًا', 'Edit operator': 'عدّل بيانات المشغّل', 'Operator deleted': 'حُذف المشغّل', 'An operator with permits or guides stays in the register.': 'المشغّل الذي لديه تصاريح أو مرشدون يبقى في السجل.',
  'Add new documents': 'أضف مستندات جديدة', 'Save documents': 'احفظ المستندات', 'Open permits': 'افتح التصاريح', 'Request documents': 'اطلب مستندات', 'Open mail': 'افتح البريد', 'Your mail app opens with this text. The request is kept here.': 'يُفتح تطبيق البريد بهذا النص، ويُحفظ الطلب هنا.', 'Documents needed': 'المستندات المطلوبة', 'Documents asked': 'المستندات التي طُلبت',
  'Block': 'احظر', 'Block operator': 'احظر المشغّل', 'New permits, renewals and guide licences are refused. Permits already issued stay valid until you suspend them.': 'تُرفض التصاريح الجديدة والتجديدات ورخص المرشدين. وتبقى التصاريح الصادرة سارية إلى أن توقفها.', 'Unblock': 'ارفع الحظر', 'Unblock operator': 'ارفع الحظر عن المشغّل', 'Blocked because': 'سبب الحظر',
  'Balance due': 'الرصيد المستحق', 'Portal account': 'حساب البوابة', 'Violations in 12 months': 'المخالفات في 12 شهرًا',

  // Performance
  'Service performance': 'أداء الخدمات', 'Services · how fast and how well each service is given, against its published standard and the happiness meter': 'الخدمات · سرعة وجودة تقديم كل خدمة مقارنةً بمعيارها المعلن ومؤشر السعادة', 'Meets standard': 'يحقق المعيار', 'Below standard': 'دون المعيار', 'Failing': 'لا يحقق المعيار', 'Not measured': 'لم يُقَس', 'Target time': 'المدة المستهدفة', 'Actual time': 'المدة الفعلية', 'On time': 'في الموعد', 'Happiness': 'السعادة', 'Online share': 'النسبة عبر الإنترنت',
  'Services on standard': 'خدمات تحقق المعيار', 'None measured yet': 'لم يُقَس شيء بعد', 'Online applications': 'الطلبات عبر الإنترنت', 'No online portal yet': 'لا توجد بوابة إلكترونية بعد', 'Average issue time': 'متوسط مدة الإصدار', 'Mystery shopper': 'المتسوق السري', 'No visit this year': 'لا زيارة هذا العام', 'Permits and guides': 'التصاريح والمرشدون', 'Happiness meter by channel': 'مؤشر السعادة حسب القناة',
  'No reading in the last 30 days. Add one with Happiness meter on the Complaints page.': 'لا قراءة في آخر 30 يومًا. أضف قراءة من «مؤشر السعادة» في صفحة الشكاوى.', 'Service charter': 'ميثاق الخدمة', 'Our promise': 'وعدنا', 'Open service': 'افتح الخدمة', 'Change standard': 'غيّر المعيار', 'Standard and fix': 'المعيار والمعالجة', 'Save standard': 'احفظ المعيار', 'Target in working days': 'المستهدف بأيام العمل',
  'What will be fixed': 'ما الذي سيُعالَج', 'Who makes the fix?': 'من ينفّذ المعالجة؟', 'By when': 'الموعد', 'Add mystery shopper visit': 'أضف زيارة متسوق سري', 'Mystery shopper visit': 'زيارة متسوق سري', 'Save visit': 'احفظ الزيارة', 'Score from 1 to 5': 'الدرجة من 1 إلى 5', 'What the visitor saw': 'ما الذي شاهده الزائر', 'Delete a visit': 'احذف زيارة', 'Visit': 'الزيارة', 'Visit deleted': 'حُذفت الزيارة',
  'No fix written yet': 'لم تُكتب معالجة بعد', 'Cases this year': 'الحالات هذا العام', 'None finished yet': 'لم يكتمل شيء بعد', 'How it is counted': 'طريقة الاحتساب', 'Working days from the complaint to the reply': 'أيام العمل من الشكوى إلى الرد', 'Working days from a complete application to the paper, without the days until payment': 'أيام العمل من اكتمال الطلب إلى صدور المستند، دون الأيام حتى السداد',
  'Issue a tour operator permit': 'إصدار تصريح مشغّل رحلات', 'Renew a permit': 'تجديد تصريح', 'Register a guide': 'تسجيل مرشد', 'Event on site permit': 'تصريح فعالية في الموقع', 'Reply to a complaint': 'الرد على شكوى',

  // Budget
  'Services budget': 'ميزانية الخدمات', 'On track': 'ضمن الخطة', 'Near limit': 'قريب من الحد', 'Over budget': 'تجاوز الميزانية', 'From line': 'من البند', 'To line': 'إلى البند', 'Needed by': 'مطلوب بحلول', 'This is more than what is free.': 'هذا أكثر من المبلغ المتاح.', 'No budget line yet.': 'لا يوجد بند ميزانية بعد.', 'Budget line': 'بند الميزانية', 'Used': 'المستخدم',
  'No budget from Finance yet': 'لا ميزانية من المالية بعد', 'Approved, not paid yet': 'معتمد ولم يُدفع بعد', 'No budget yet': 'لا ميزانية بعد', 'Transfers pending': 'مناقلات معلّقة', 'Lines over budget': 'بنود تجاوزت الميزانية', 'All within budget': 'الكل ضمن الميزانية', 'Refunds waiting for Finance': 'استردادات بانتظار المالية', 'Asked for on the Fees page': 'طُلبت من صفحة الرسوم',
  'Confirm refund': 'أكّد الاسترداد', 'Refund reference': 'مرجع الاسترداد', 'Refuse': 'ارفض', 'Open budget transfers': 'مناقلات الميزانية المفتوحة', 'Asked for and not applied yet': 'طُلبت ولم تُنفَّذ بعد', 'Take a request back': 'اسحب طلبًا', 'Take back': 'اسحب', 'Request': 'الطلب', 'Request taken back': 'سُحب الطلب', 'Budget history': 'سجل الميزانية',
  'No transfer or cost is recorded yet.': 'لم تُسجَّل مناقلة أو تكلفة بعد.', 'Request budget transfer': 'اطلب مناقلة ميزانية', 'Transfer': 'المناقلة', 'Reject transfer': 'ارفض المناقلة', 'Ask for money': 'اطلب مبلغًا', 'Ask for money on this line': 'اطلب مبلغًا لهذا البند', 'Record a cost': 'سجّل تكلفة', 'Save cost': 'احفظ التكلفة', 'For small costs that are not a purchase request.': 'للتكاليف الصغيرة التي ليست طلب شراء.',
  'What was paid?': 'ما الذي دُفع؟', 'Receipt number': 'رقم الإيصال', 'Receipt': 'الإيصال', 'Ask for a purchase': 'اطلب شراءً', 'The money is kept on this line until Finance pays or refuses.': 'يُحجز المبلغ في هذا البند إلى أن تدفع المالية أو ترفض.', 'What is needed?': 'ما المطلوب؟', 'Quotation': 'عرض السعر', 'Free': 'المتاح',
  'Permits office': 'مكتب التصاريح', 'Systems': 'الأنظمة', 'Operating': 'تشغيلي', 'Not on a line yet': 'غير موزَّع على بند بعد', 'Rejected by Finance': 'رفضته المالية',

  // Messages after a change
  'Approved. Ask Finance for the invoice now.': 'تم الاعتماد. اطلب الفاتورة من المالية الآن.', 'Approved. Finance is next.': 'تم الاعتماد. الخطوة التالية لدى المالية.', 'Blocked. New permits and renewals are refused.': 'تم الحظر. تُرفض التصاريح الجديدة والتجديدات.', 'Certificate ready': 'الشهادة جاهزة', 'Cost recorded': 'سُجّلت التكلفة',
  'Documents are complete. The manager decides now.': 'المستندات مكتملة. القرار الآن للمدير.', 'Documents saved': 'حُفظت المستندات', 'Fee schedule saved': 'حُفظ جدول الرسوم', 'Feedback saved': 'حُفظت الملاحظة', 'Finance has the proof. The invoice becomes Paid when Finance records the receipt.': 'وصل إثبات الدفع إلى المالية. تصبح الفاتورة مدفوعة عندما تسجّل المالية الإيصال.',
  'Guide card ready': 'بطاقة المرشد جاهزة', 'Guide saved': 'حُفظت بيانات المرشد', 'Happiness meter saved': 'حُفظ مؤشر السعادة', 'Operator saved': 'حُفظت بيانات المشغّل', 'Refund refused': 'رُفض الاسترداد', 'Reminder kept': 'حُفظ التذكير', 'Renewal notice kept': 'حُفظ إشعار التجديد', 'Reply saved': 'حُفظ الرد', 'Request kept': 'حُفظ الطلب', 'Request saved': 'حُفظ الطلب',
  'Returned for documents': 'أُعيد لاستكمال المستندات', 'Sent to Finance': 'أُرسل إلى المالية', 'Sent to the Services Manager': 'أُرسل إلى مدير الخدمات', 'Site check saved': 'حُفظ التفتيش', 'Standard saved': 'حُفظ المعيار', 'Suspended. The certificate shows it at once.': 'تم الإيقاف. يظهر ذلك في الشهادة فورًا.', 'Suspended. The guide card shows it at once.': 'تم الإيقاف. يظهر ذلك في بطاقة المرشد فورًا.',
  'The draft invoice is in Finance, Receivables.': 'مسودة الفاتورة في المالية، الذمم المدينة.', 'The permit is valid again': 'عاد التصريح ساريًا', 'The licence is valid again': 'عادت الرخصة سارية', 'The permit stays valid': 'يبقى التصريح ساريًا', 'The permit is suspended. Its certificate shows it at once.': 'أُوقف التصريح. يظهر ذلك في شهادته فورًا.', 'The Services Manager decides now': 'القرار الآن لمدير الخدمات',
  'Training hours saved': 'حُفظت ساعات التدريب', 'Visit saved': 'حُفظت الزيارة', 'Permit returned': 'أُعيد التصريح', 'Permit rejected': 'رُفض التصريح', 'Guide returned': 'أُعيد طلب المرشد', 'Guide rejected': 'رُفض المرشد', 'Permit saved': 'حُفظ التصريح', 'Draft saved': 'حُفظت المسودة', 'Sent for the document check': 'أُرسل لتدقيق المستندات',
  'Closed here and in the Marketing inbox': 'أُغلق هنا وفي صندوق وارد التسويق', 'Failed. Add a warning or a fine if one is needed.': 'غير ناجح. أضف إنذارًا أو غرامة إذا لزم.', 'Warning kept': 'حُفظ الإنذار', 'Warning kept. Two serious violations opened a suspension review.': 'حُفظ الإنذار. فُتحت مراجعة إيقاف بسبب مخالفتين جسيمتين.', 'First aid saved': 'حُفظت الإسعافات الأولية', 'First aid saved. The licence is valid again.': 'حُفظت الإسعافات الأولية. عادت الرخصة سارية.',
  'The fine is in Destinations, Fines.': 'الغرامة في الوجهات، قسم الغرامات.', 'The fine is in Destinations, Fines. Two serious violations opened a suspension review.': 'الغرامة في الوجهات، قسم الغرامات. فُتحت مراجعة إيقاف بسبب مخالفتين جسيمتين.',
};

/** Counted things are written "word: 3", which is right for every number in Arabic. */
const COUNTED: Record<string, string> = {
  holder: 'أصحاب التصاريح', day: 'الأيام', fine: 'الغرامات', invoice: 'الفواتير', 'paid invoice': 'الفواتير المدفوعة', visit: 'الزيارات', operator: 'المشغّلون', 'licensed guide': 'المرشدون المرخّصون', problem: 'المشكلات', answer: 'الإجابات', hour: 'الساعات', record: 'السجلات', file: 'الملفات',
};

type Word = (text: string) => string;
/** [sentence with numbers or names in it, Arabic]; `ar` translates a part that is itself a known word. */
const MONTHS_AR: Record<string, string> = { Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', May: 'مايو', Jun: 'يونيو', Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر' };
const when = (text: string) => text.replace(/[A-Z][a-z]{2}$/, month => MONTHS_AR[month] || month);
const WHEN = '(\\d\\d:\\d\\d|\\d{1,2} [A-Z][a-z]{2})';
const SHARED: [RegExp, (m: string[], ar: Word) => string][] = [
  // The map of the sites
  [/^(Open|Limited access|Closed), (\d+) now$/, (m, ar) => `${m[1] === 'Open' ? 'مفتوح' : m[1] === 'Closed' ? 'مغلق' : ar(m[1])}، الآن ${m[2]}`],
  [new RegExp(`^since ${WHEN}$`), m => `منذ ${when(m[1])}`], [new RegExp(`^until ${WHEN}$`), m => `حتى ${when(m[1])}`], [new RegExp(`^(.+) until ${WHEN}$`), (m, ar) => `${ar(m[1])} حتى ${when(m[2])}`],
  [/^check-in due (\d\d:\d\d)$/, m => `موعد التواصل ${m[1]}`], [/^check-in late since (\d\d:\d\d)$/, m => `تأخر التواصل منذ ${m[1]}`],
  [new RegExp(`^(.+), (Low|Medium|High) · ${WHEN}$`), (m, ar) => `${ar(m[1])}، ${ar(m[2])} · ${when(m[3])}`],
  [/^(Medical|Missing person|Vehicle|Fire|Damage|Wildlife|Other), (Low|Medium|High)$/, (m, ar) => `${ar(m[1])}، ${ar(m[2])}`], [/^([\d.]+) km$/, m => `${m[1]} كم`],
  [/^North is up · ([\d.]+) km between lines$/, m => `الشمال إلى الأعلى · ${m[1]} كم بين الخطوط`], [/^(\d+) more here$/, m => `هنا أيضًا: ${m[1]}`], [/^([\d,]+) of ([\d,]+)$/, m => `${m[1]} من ${m[2]}`],
  [/^Updated (\d\d:\d\d)$/, m => `آخر تحديث ${m[1]}`],
  [/^Showing (\d+)[–-](\d+) of (\d+) · (\d+) in total$/, m => `عرض ${m[1]}–${m[2]} من ${m[3]} · الإجمالي ${m[4]}`],
  [/^· (\d+) in total$/, m => `· الإجمالي ${m[1]}`],
  [/^(\d+) selected rows$/, m => `الصفوف المحددة: ${m[1]}`],
  [/^Search (.+)$/, (m, ar) => `ابحث في ${ar(m[1])}`],
  [/^(View|Edit|Delete|Select) ([A-Z]{2,}[-\d][\w-]*)$/, m => `${({ View: 'اعرض', Edit: 'عدّل', Delete: 'احذف', Select: 'حدّد' } as Record<string, string>)[m[1]]} ${m[2]}`],
  [/^Delete ([A-Z]{2,}[-\d][\w-]*)\?$/, m => `هل تريد حذف ${m[1]}؟`],
  [/^Download ([A-Z]{2,}[-\d][\w-]*) as PDF$/, m => `نزّل ${m[1]} بصيغة PDF`],
  [/^([A-Z]{2,}[-\d][\w-]*) deleted$/, m => `حُذف ${m[1]}`],
  [/^(\d+) records deleted$/, m => `السجلات المحذوفة: ${m[1]}`],
  [/^((?:PDF|JPG|PNG|MP4|GPX)(?:, (?:PDF|JPG|PNG|MP4|GPX))*) · up to 10 MB$/, m => `${m[1].replace(/, /g, '، ')} · حتى 10 ميغابايت`],
];
const listOf = (text: string, ar: Word) => text.split(', ').map(ar).join('، ');
const steps = (text: string, ar: Word) => text.split(' → ').map(ar).join(' ← ');
const SERVICES: typeof SHARED = [
  [/^After you submit: (.+)$/, (m, ar) => `بعد التقديم: ${steps(m[1], ar)}`],
  [/^Submitted — now with (.+)$/, (m, ar) => `تم التقديم: ${steps(m[1], ar)}`],
  [/^(Tour operator|Camping|Diving|Filming|Event on site) · (.+)$/, (m, ar) => `${ar(m[1])} · ${ar(m[2])}`],
  [/^Category ([ABC])$/, m => `الفئة ${m[1]}`],
  [/^(Collected|Fines|Answered on time|Applications) · (\d{4})$/, (m, ar) => `${({ Collected: 'المحصَّل', Fines: 'الغرامات', 'Answered on time': 'تم الرد في الموعد' } as Record<string, string>)[m[1]] || ar(m[1])} · ${m[2]}`],
  [/^(Budget|Standard|Service charter) (\d{4})$/, (m, ar) => `${({ Budget: 'ميزانية', Standard: 'معيار' } as Record<string, string>)[m[1]] || ar(m[1])} ${m[2]}`],
  [/^Services · approved budget, commitments and spend for (\d{4})$/, m => `الخدمات · الميزانية المعتمدة والالتزامات والمصروف لعام ${m[1]}`],
  [/^Finance has not set a budget for Services for (\d{4}) yet\.$/, m => `لم تحدد المالية ميزانية للخدمات لعام ${m[1]} بعد.`],
  [/^Finance has given (AED [\d,.]+) for (\d{4})\. (AED [\d,.]+) is not on a line yet\.$/, m => `خصّصت المالية ${m[1]} لعام ${m[2]}. منها ${m[3]} غير موزَّعة على بند بعد.`],
  [/^(AED [\d,.]+) from Finance$/, m => `${m[1]} من المالية`],
  [/^(\d+%) of approved$/, m => `${m[1]} من المعتمد`], [/^(\d+%) left$/, m => `المتبقي ${m[1]}`],
  [/^(\d+) from this month$/, m => `من هذا الشهر: ${m[1]}`], [/^Past (\d+) working days$/, m => `تجاوزت مدة أيام العمل المحددة (${m[1]})`],
  [/^Replied in (\d+) days$/, m => `الرد خلال المدة المحددة (${m[1]} أيام)`], [/^A complaint gets a reply in (\d+) working days\.$/, m => `يُرد على الشكوى خلال ${m[1]} أيام عمل.`], [/^(\d+) passed to staff$/, m => `أُبلغ بها الموظفون: ${m[1]}`],
  [/^(\d+) with Finance$/, m => `لدى المالية: ${m[1]}`], [/^(\d+) waiting for a signature$/, m => `بانتظار التوقيع: ${m[1]}`], [/^(\d+) with first aid expired$/, m => `انتهت إسعافاتهم الأولية: ${m[1]}`],
  [/^With (\d+) operators?$/, m => `لدى المشغّلين: ${m[1]}`], [/^Need (\d+) a year$/, m => `المطلوب ${m[1]} في السنة`], [/^(\d+) of (\d+)$/, m => `${m[1]} من ${m[2]}`],
  [/^Waiting for (?:the )?(.+)$/, (m, ar) => `بانتظار ${ar(m[1])}`], [/^(\d+) done$/, m => `المنجز: ${m[1]}`], [/^None in (\d+) days$/, m => `لا شيء خلال ${m[1]} يومًا`], [/^Next (\d.+)$/, m => `التالي ${m[1]}`],
  [/^Documents due · (\d+) days$/, m => `مستندات مستحقة · ${m[1]} يومًا`], [/^(\d+) with no dates recorded$/, m => `بلا تواريخ مسجَّلة: ${m[1]}`], [/^(\d+) of (\d+) have a score$/, m => `لديهم درجة: ${m[1]} من ${m[2]}`],
  [/^(\d+) measured this year$/, m => `قيست هذا العام: ${m[1]}`], [/^Oldest (\d+) days?$/, m => `الأقدم بالأيام: ${m[1]}`], [/^(\d+) of (\d+) notices sent$/, m => `الإشعارات المرسلة: ${m[1]} من ${m[2]}`],
  [/^Target (\d+) (?:working )?days?$/, m => `المستهدف بالأيام: ${m[1]}`], [/^Days a holder may still work \(now (\d+)\)$/, m => `الأيام التي يمكن لصاحب التصريح العمل خلالها بعد الانتهاء (الآن ${m[1]})`],
  [/^Only the (Services Manager|General Manager) can change fees\. Each fee shows on its permit\.$/, (m, ar) => `لا يغيّر الرسوم إلا ${ar(m[1])}. ويظهر كل رسم في تصريحه.`],
  [/^Only (?:the person who .+|its owner) or the (Services Manager|General Manager) can (?:delete|change) (?:it|this|the guide)\.$/, (m, ar) => `لا يمكن ذلك إلا لصاحب السجل أو ${ar(m[1])}.`],
  [/^Documents for this type: (.+)\.$/, (m, ar) => `مستندات هذا النوع: ${listOf(m[1], ar)}.`],
  [/^(To check|Missing|Complete): (.+)$/, (m, ar) => `${({ 'To check': 'للتدقيق', Missing: 'ناقص', Complete: 'مكتمل' } as Record<string, string>)[m[1]]}: ${listOf(m[2], ar)}`],
  [/^QR code shows (.+) now$/, (m, ar) => `يعرض رمز QR الآن: ${ar(m[1])}`], [/^None sent\. They go out at 60, 30, 7 days\.$/, () => 'لم يُرسَل شيء. تُرسَل قبل 60 و30 و7 أيام.'],
  [/^(\S+) is waiting for the document check$/, m => `${m[1]} بانتظار تدقيق المستندات`], [/^(.+) is waiting for the (Services Manager)$/, (m, ar) => `${m[1]} بانتظار ${ar(m[2])}`],
  [/^Approved without a fee\. (\S+) is issued\.$/, m => `تم الاعتماد بلا رسوم. صدر ${m[1]}.`], [/^(\S+) is issued\. The certificate is ready to print\.$/, m => `صدر ${m[1]}. الشهادة جاهزة للطباعة.`], [/^(\S+) is the renewal\. It waits for the document check\.$/, m => `${m[1]} هو التجديد، وهو بانتظار تدقيق المستندات.`],
  [/^Approved\. The (.+) is next\.$/, (m, ar) => `تم الاعتماد. الخطوة التالية لدى ${ar(m[1])}.`],
  [/^Letter (\S+) is a draft in Administration, Outgoing\.$/, m => `الرسالة ${m[1]} مسودة في الإدارة، قسم الصادر.`], [/^Refund kept\. Credit note (\S+) is a draft in Finance\.$/, m => `حُفظ الاسترداد. الإشعار الدائن ${m[1]} مسودة في المالية.`],
  [/^(\S+) is logged$/, m => `سُجّل ${m[1]}`], [/^(\S+) is planned$/, m => `تم التخطيط لـ ${m[1]}`], [/^(\S+) is licensed$/, m => `صدرت الرخصة ${m[1]}`], [/^Renewed until (.+)$/, m => `جُدّد حتى ${m[1]}`], [/^Next follow-up on (.+)$/, m => `المتابعة التالية في ${m[1]}`],
  [/^(\d+) working days?$/, m => `أيام العمل: ${m[1]}`],
  [/^(Rejected|Returned): (.+)$/, (m, ar) => `${ar(m[1])}: ${m[2]}`],
  [/^(AED [\d,.]+) · (Standard 5%|Zero rated|Exempt|Outside VAT)$/, (m, ar) => `${m[1]} · ${ar(m[2])}`],
  [/^(Tour operator|Guided group|Camping|Diving|Filming|Event) check$/, (m, ar) => `تفتيش ${ar(m[1] === 'Event' ? 'Event on site' : m[1])}`],
  [/^(Tour operator|Guided group|Camping|Diving|Filming|Event) check · (.+)$/, (m, ar) => `${ar(`${m[1]} check`)} · ${m[2]}`],
  [/^(Serious|Minor) (warning|fine)$/, (m, ar) => `${m[2] === 'fine' ? 'غرامة' : 'إنذار'} · مخالفة ${ar(m[1])}`],
  [/^2 serious violations in 12 months · since (.+)$/, m => `مخالفتان جسيمتان خلال 12 شهرًا · منذ ${m[1]}`],
  [/^(.+) · since (\d.+)$/, m => `${m[1]} · منذ ${m[2]}`],
  [/^Follow-up (\d.+)$/, m => `المتابعة في ${m[1]}`],
  [/^2 serious violations in 12 months$/, () => 'مخالفتان جسيمتان خلال 12 شهرًا'],
  [/^Suspend (.+)$/, m => `أوقف ${m[1]}`],
  [/^Keep (.+) valid$/, m => `أبقِ ${m[1]} ساريًا`],
  [/^(\d+) violations? in 12 months$/, m => `المخالفات في 12 شهرًا: ${m[1]}`],
  [/^([A-Z]+-[\d-]+) · (Issued|Renewal due|Expired|Suspended|draft)$/, (m, ar) => `${m[1]} · ${ar(m[2] === 'draft' ? 'Draft' : m[2])}`],
  [/^(Fixed|Not fixed) · (.+)$/, (m, ar) => `${ar(m[1])} · ${m[2]}`],
  [/^(Guide|Operator): (.+)$/, (m, ar) => `${ar(m[1])}: ${m[2]}`],
  [/^Permit ends on (.+)$/, m => `ينتهي التصريح في ${m[1]}`],
];

const onServices = () => typeof window !== 'undefined' && /^\/services(\/|$)/.test(window.location.pathname);

/** The Arabic for one label, or null. `known` is the lookup of the other dictionaries. */
export function pageWordAr(text: string, known: (word: string) => string | null = () => null): string | null {
  const services = onServices();
  const word = (t: string) => (services ? SERVICES_AR[t] : undefined) ?? TEMPLATE_AR[t] ?? null;
  const plain = word(text);
  if (plain) return plain;
  const ar: Word = t => word(t) ?? known(t) ?? patterns(t) ?? t;
  const patterns = (t: string): string | null => {
    for (const [shape, say] of services ? [...SERVICES, ...SHARED] : SHARED) { const m = t.match(shape); if (m) return say(m, ar); }
    const counted = services ? t.match(/^(\d+) (.+?)s?$/) : null;
    if (counted && COUNTED[counted[2]]) return `${COUNTED[counted[2]]}: ${counted[1]}`;
    // A list or a row of steps, only when every part is a known word: site and company names stay as written.
    for (const [mark, joined] of [[' → ', ' ← '], ['; ', '؛ '], [', ', '، ']]) {
      const parts = t.split(mark);
      if (services && parts.length > 1 && parts.every(part => word(part) ?? known(part) ?? patterns(part))) return parts.map(ar).join(joined);
    }
    return null;
  };
  return patterns(text);
}
