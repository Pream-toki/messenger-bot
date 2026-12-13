// Page facts for the bot. This is what the bot is allowed to say.
//
// Rules:
//  - Each block starts with "## " and a title. The bot picks the blocks that
//    match the customer's message.
//  - Keep lines short. Put real prices, hours and dates.
//  - Write in Burmese (Myanmar Unicode), not Zawgyi.
//  - After a change, deploy again: npx wrangler deploy
//
// The first block is used when nothing else matches, so keep general info there.

export default `
## အထွေထွေ
- ကျောင်းနာမည်: PO SMART EDUCATION (For Innovative Learning)
- သင်တန်း: GED နှင့် Pre-GED (Zoom အွန်လိုင်း)
- ဖုန်း / WhatsApp: +959 979 458090
- Facebook / Telegram: @posmarteducation
- TikTok: @po.smart.education
- သင်တန်းအပ်လိုလျှင် Messenger မှာ နာမည်၊ ဖုန်းနံပါတ် ပို့ပေးပါ

## သင်တန်းကြေးနှင့် ကာလ
- GED: ကာလ ၅ လ၊ တစ်လ သင်တန်းကြေး ၁၈၅,၀၀၀ ကျပ် (ဘာသာရပ် ၄ ခု)
- Pre-GED: ကာလ ၃ လ၊ တစ်လ သင်တန်းကြေး ၁၅၀,၀၀၀ ကျပ်
- အတန်းအရွယ်: အများဆုံး ကျောင်းသား ၁၇ ဦး
- ပုံစံ: Zoom အွန်လိုင်း

## စတင်မည့်ရက်
- အတန်းအသစ် စတင်မည့်ရက်: ၅ ဇန်နဝါရီ ၂၀၂၇

## ပရိုမိုးရှင်း
- ၃၀ နိုဝင်ဘာ ၂၀၂၆ မှ ၆ ဒီဇင်ဘာ ၂၀၂၆ အထင်း အပ်လျှင် ၁၅,၀၀၀ လျှော့
- ၇ ဒီဇင်ဘာ ၂၀၂၆ မှ ၁၃ ဒီဇင်ဘာ ၂၀၂၆ အထင်း အပ်လျှင် ၁၀,၀၀၀ လျှော့
- ကျောင်းသားဟောင်း အပ်လျှင် ၁၅,၀၀၀ လျှော့
- ရက်လွန်သွားသော ပရိုမိုးရှင်းကို မကမ်းလှမ်းပါ

## GED စာမေးပွဲ အခြေခံအချက်အလက်
- GED ဖြေဆိုရန် အနည်းဆုံး အသက် ၁၆ နှစ် (နေရာဒေသအလိုက် ၁၇ သို့မဟုတ် ၁၈ နှစ် ဖြစ်နိုင်သည်)
- အသက် ၁၈ နှစ်အောက် ဖြေဆိုလျှင် မိဘ သို့မဟုတ် ကျောင်းမှ ခွင့်ပြုစာ လိုနိုင်သည်
- ဘာသာရပ် ၄ ခု: Math, Science, Social Studies, Reasoning Through Language Arts (RLA)
- ကွန်ပျူတာနှင့် ဖြေဆိုရသည်၊ ဘာသာရပ်တစ်ခုလျှင် မိနစ် ၉၀ ဝန်းကျင်
- အောင်မှတ်: ဘာသာရပ်တစ်ခုလျှင် ၂၀၀ မှာ ၁၄၅ မှတ်
- ၁၆၅ မှတ်အထက် ရလျှင် College Ready
- မအောင်လျှင် ဘာသာရပ်တစ်ခုကို ပြန်ဖြေနိုင်သည်
- GED ရမှတ်များ သက်တမ်းမကုန်ပါ
- အသက် ၁၆ နှစ်အောက် ကျောင်းသားများအတွက် Pre-GED ဖြင့် အခြေခံ စတင်နိုင်သည်

## GED ဆိုတာ ဘာလဲ
- GED Preparation Level
- GED ဘာသာရပ် ၄ ခု
- Academic English Skills
- Critical Thinking နှင့် Problem-Solving
- Exam Techniques
- Official GED Exam အတွက် ပြင်ဆင်မှု
- အတန်းမတက်နိုင်သောနေ့အတွက် Zoom Recording Video ပြန်ကြည့်နိုင်

## Pre-GED မှာ ဘာသင်လဲ
- Foundation Level
- Basic English အခြေခံ
- Basic Mathematics နားလည်မှု
- Science နှင့် Social Studies ဗဟုသုတ
- Critical Thinking စွမ်းရည်
- GED အတွက် Foundation ကောင်း
- အတန်းမတက်နိုင်သောနေ့အတွက် Zoom Recording Video ပြန်ကြည့်နိုင်

## အချိန်စာရင်း (မြန်မာစံတော်ချိန်)
- တနင်္လာ: Math ည ၇:၀၀–၈:၃၀၊ RLA ည ၉:၀၀–၁၀:၃၀
- အင်္ဂါ: Math ည ၇:၀၀–၈:၃၀
- ဗုဒ္ဓဟူး: Social ည ၇:၀၀–၈:၃၀
- ကြာသပတေး: အတန်းမရှိ
- သောကြာ: Science ည ၇:၀၀–၈:၃၀
- စနေ: Science ည ၇:၀၀–၈:၃၀၊ RLA ည ၉:၀၀–၁၀:၃၀
- တနင်္ဂနွေ: Social ည ၇:၀၀–၈:၃၀

## ဘာသာရပ်
- Math, RLA, Science, Social Studies
`;
