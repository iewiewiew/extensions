/* global WangManyu */
var WangManyu = WangManyu || {};

WangManyu.PHOTOS = [
  'assets/photos/glass-cover.png',
  'assets/photos/glass-01.jpg',
  'assets/photos/glass-02.jpg',
  'assets/photos/glass-03.jpg',
  'assets/photos/glass-04.jpg',
  'assets/photos/glass-05.jpg',
  'assets/photos/glass-06.jpg',
  'assets/photos/glass-07.jpg',
  'assets/photos/glass-08.jpg',
  'assets/photos/glass-09.jpg',
  'assets/photos/glass-10.jpg',
  'assets/photos/glass-11.jpg',
  'assets/photos/glass-12.jpg',
  'assets/photos/202506-GLASS.jpg',
  'assets/photos/blogworld-01.jpg',
  'assets/photos/blogworld-02.jpg',
  'assets/photos/blogworld-03.jpg',
  'assets/photos/blogworld-04.jpg',
  'assets/photos/blogworld-05.jpg',
  'assets/photos/blogworld-06.jpg',
  'assets/photos/blogworld-07.jpg',
  'assets/photos/blogworld-08.jpg',
  'assets/photos/blogworld-09.jpg',
  'assets/photos/blogworld-10.jpg',
  'assets/photos/blogworld-11.jpg'
];

WangManyu.QUOTES = [
  '稳住节奏，这一拍你拿得下。',
  '曼昱气场拉满，干活状态直接拉满',
  '今天也要像最后一分一样认真。',
  '像曼昱稳接每一球一样，稳稳搞定手头工作',
  '上班和打球一样，关键分不能软。',
  '把杂念清掉，只盯眼前这一板。',
  '沉下心蓄力，下一秒直接逆风翻盘',
  '状态不好也没关系，先上场再说。',
  '曼昱眼神自带气场，今天上班顺风顺水',
  '再扛一轮，逆转常常在后面。',
  '专注当下，别想太多未来的回合。',
  '把困难当成旋转球，适应它。',
  '这一班岗，打出你的统治力。',
  '别内耗，直接开球。',
  '每一次坚持，都是在给自己加分。',
  '今天也要做那个不好惹的人。',
  '看曼昱提士气，今天打工轻轻松松',
  '像曼昱一样，硬碰硬也不退。',
  '把今天当成决赛局来打。'
];

WangManyu.pickQuote = function pickQuote(lastQuote) {
  if (!WangManyu.QUOTES.length) {
    return '';
  }

  if (WangManyu.QUOTES.length === 1) {
    return WangManyu.QUOTES[0];
  }

  var quote = WangManyu.QUOTES[Math.floor(Math.random() * WangManyu.QUOTES.length)];
  var guard = 0;
  while (quote === lastQuote && guard < 8) {
    quote = WangManyu.QUOTES[Math.floor(Math.random() * WangManyu.QUOTES.length)];
    guard += 1;
  }
  return quote;
};
