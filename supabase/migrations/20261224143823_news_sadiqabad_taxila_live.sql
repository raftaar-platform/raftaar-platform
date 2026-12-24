-- Newsroom (founder, 24 Dec 2026): Sadiqabad and Taxila are live.
insert into public.news_posts (slug, title_en, title_ur, summary_en, summary_ur, body_en, body_ur, status, published_at)
values
('sadiqabad-and-taxila-live',
 'Sadiqabad and Taxila are live: 12 cities now',
 'صادق آباد اور ٹیکسلا لائیو: اب 12 شہر',
 'Pickup and drop-off points are now open in Sadiqabad (Aslam Town) and Taxila (New City Phase II, F Block), bringing Raftaar Express to twelve cities.',
 'صادق آباد (اسلم ٹاؤن) اور ٹیکسلا (نیو سٹی فیز 2، ایف بلاک) میں پک اپ اور ڈراپ آف پوائنٹس کھل گئے ہیں، اور رفتار ایکسپریس اب بارہ شہروں میں ہے۔',
 E'Sellers and customers in Sadiqabad can now hand in and collect parcels at our point in Aslam Town. In Taxila, the point is in New City Phase II, F Block.\n\nBoth cities get the same service as the rest of the network: home pickup by a verified rider, a delivery code at the door, cash on delivery paid out on time, and an automatic refund of the delivery fee to the seller if we are more than one working day late.\n\nThe full list of cities and points is on raftaarexpress.pk/cities.',
 E'صادق آباد کے سیلر اور کسٹمر اب اسلم ٹاؤن میں ہمارے پوائنٹ پر پارسل دے اور لے سکتے ہیں۔ ٹیکسلا میں پوائنٹ نیو سٹی فیز 2، ایف بلاک میں ہے۔\n\nدونوں شہروں کو وہی سروس ملے گی جو باقی نیٹ ورک کو: تصدیق شدہ رائیڈر کے ذریعے گھر سے پک اپ، دروازے پر ڈیلیوری کوڈ، وقت پر COD کی ادائیگی، اور اگر ہم ایک کام کے دن سے زیادہ دیر کریں تو سیلر کو ڈیلیوری فیس خود بخود واپس۔\n\nتمام شہروں اور پوائنٹس کی فہرست raftaarexpress.pk/cities پر ہے۔',
 'PUBLISHED', '2026-12-24 20:00+05')
on conflict (slug) do nothing;
