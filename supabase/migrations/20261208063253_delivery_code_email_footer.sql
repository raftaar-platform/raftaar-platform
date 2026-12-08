-- T-064 follow-up: the delivery_code emails get the standard footer and Urdu subject prefix (T-080 rule).
update public.email_templates
set body = E'Assalam-o-Alaikum,\n\nYour Raftaar Express parcel {{awb}} is out for delivery. Your delivery code is {{code}}.\n\nTell the rider this code only when the parcel is in your hands. It works until 12 noon tomorrow. Raftaar Express will never ask for this code by phone.\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'
where template = 'delivery_code' and locale = 'en';

update public.email_templates
set subject = 'Raftaar Express: پارسل {{awb}} کا ڈیلیوری کوڈ: {{code}}',
    body = E'السلام علیکم،\n\nرفتار ایکسپریس کا آپ کا پارسل {{awb}} ڈیلیوری کے لیے نکل گیا ہے۔ آپ کا ڈیلیوری کوڈ {{code}} ہے۔\n\nیہ کوڈ رائیڈر کو صرف تب بتائیں جب پارسل آپ کے ہاتھ میں ہو۔ یہ کل دوپہر 12 بجے تک کارآمد ہے۔ رفتار ایکسپریس فون پر کبھی یہ کوڈ نہیں مانگے گا۔\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.'
where template = 'delivery_code' and locale = 'ur';
