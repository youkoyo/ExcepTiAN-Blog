type LocalQuestion = {
  question: string
  choices: readonly [string, string, string]
  answer: string
  detail: string
}

type GeographyQuestion = {
  keyword: string
  city: string
  correct: 0 | 1 | 2
  source: `https://${string}`
  text: Record<'zh' | 'en' | 'ja', LocalQuestion>
}

// Keep the option order consistent across translations and cite the place facts.
export const geographyQuestions: readonly GeographyQuestion[] = [
  {
    keyword: '宇宙地镇',
    city: '赤峰',
    correct: 0,
    source:
      'https://www.kskt.gov.cn/xwzx/kq_dqdt/202309/t20230906_2131567.html',
    text: {
      zh: {
        question: '宇宙地镇在哪儿？',
        choices: ['内蒙古', '甘肃', '新疆'],
        answer: '内蒙古赤峰市克什克腾旗',
        detail: '镇上还有一个名字同样有趣的村子，叫很黑村。',
      },
      en: {
        question: 'Where is Yuzhoudi Town?',
        choices: ['Inner Mongolia', 'Gansu', 'Xinjiang'],
        answer: 'Hexigten Banner, Chifeng, Inner Mongolia',
        detail:
          'There is a village in the town called Henhei, a name that reads like “very dark”.',
      },
      ja: {
        question: '宇宙地鎮はどこにある？',
        choices: ['内モンゴル自治区', '甘粛省', '新疆ウイグル自治区'],
        answer: '内モンゴル自治区赤峰市ヘシグテン旗',
        detail:
          '鎮内には、「とても暗い」とも読める很黒村という集落があります。',
      },
    },
  },
  {
    keyword: '南极镇',
    city: '宁国',
    correct: 1,
    source: 'https://www.ningguo.gov.cn/Content/show/1729867.html',
    text: {
      zh: {
        question: '南极镇在哪儿？',
        choices: ['湖南', '安徽', '江西'],
        answer: '安徽省宣城市宁国市',
        detail: '这里原来叫南极乡，撤乡设镇后保留了「南极」这个名字。',
      },
      en: {
        question: 'Where is Nanji (“South Pole”) Town?',
        choices: ['Hunan', 'Anhui', 'Jiangxi'],
        answer: 'Ningguo, Xuancheng, Anhui',
        detail:
          'The place kept its name when it was reorganized from a township into a town.',
      },
      ja: {
        question: '南極鎮はどこにある？',
        choices: ['湖南省', '安徽省', '江西省'],
        answer: '安徽省宣城市寧国市',
        detail:
          '南極郷から行政区分が鎮に変わった後も、「南極」の名前が残りました。',
      },
    },
  },
  {
    keyword: '北极村',
    city: '漠河',
    correct: 2,
    source: 'https://www.mohe.gov.cn/mohe/c101210/202309/c13_258538.shtml',
    text: {
      zh: {
        question: '漠河的北极村在哪个省？',
        choices: ['吉林', '辽宁', '黑龙江'],
        answer: '黑龙江省大兴安岭地区漠河市',
        detail: '村子位于黑龙江上游南岸，隔江就是俄罗斯。',
      },
      en: {
        question: 'Which province is Mohe’s Beiji (“North Pole”) Village in?',
        choices: ['Jilin', 'Liaoning', 'Heilongjiang'],
        answer: 'Mohe, Daxing’anling, Heilongjiang',
        detail:
          'The village sits on the southern bank of the upper Heilongjiang River, across from Russia.',
      },
      ja: {
        question: '漠河の北極村はどの省にある？',
        choices: ['吉林省', '遼寧省', '黒竜江省'],
        answer: '黒竜江省大興安嶺地区漠河市',
        detail:
          '村は黒竜江上流の南岸にあり、川を挟んでロシアと向かい合っています。',
      },
    },
  },
  {
    keyword: '十八洞村',
    city: '湘西',
    correct: 1,
    source:
      'https://www.hunan.gov.cn/hnszf/hnyw/sy/hnyw1/201909/t20190916_10390423.html',
    text: {
      zh: {
        question: '十八洞村在哪个省？',
        choices: ['贵州', '湖南', '湖北'],
        answer: '湖南省湘西土家族苗族自治州花垣县',
        detail: '村名来自附近山里十八座天然溶洞。',
      },
      en: {
        question: 'Which province is Shibadong (“Eighteen Caves”) Village in?',
        choices: ['Guizhou', 'Hunan', 'Hubei'],
        answer: 'Huayuan County, Xiangxi, Hunan',
        detail:
          'The village takes its name from eighteen natural caves in the surrounding hills.',
      },
      ja: {
        question: '十八洞村はどの省にある？',
        choices: ['貴州省', '湖南省', '湖北省'],
        answer: '湖南省湘西トゥチャ族ミャオ族自治州花垣県',
        detail: '近くの山にある十八の天然の洞窟が村名の由来です。',
      },
    },
  },
]

/** Open a named place in Amap's official search UI without a map SDK. */
export function geographyMapHref(
  question: Pick<GeographyQuestion, 'keyword' | 'city'>,
) {
  const url = new URL('https://uri.amap.com/search')
  url.search = new URLSearchParams({
    keyword: question.keyword,
    city: question.city,
    view: 'map',
    src: 'TiANBlog',
    callnative: '0',
  }).toString()
  return url.href
}
