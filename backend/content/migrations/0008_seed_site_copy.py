"""Populate each language with the shipped copy and new original quotes."""

from django.db import migrations

INITIAL_COPY = {
    "zh": {
        "welcome": "欢迎来到 TiAN 的个人博客。这里写写日常，记下生活里值得回味的片段，也留一页给正在做的项目，收纳一路上的灵感、尝试与进展。",
        "about": "个人开发笔记、Python 全栈项目与 AI 应用实践。",
        "quotes": (
            "当第一颗卫星飞向大气层外，我们便以为自己终有一日会征服宇宙。",
            "我们把望远镜指向深空，接住的却是宇宙年轻时发出的光。",
            "月面没有风。半个世纪前留下的脚印，还在等待下一位来客。",
            "远行的探测器带着一张唱片，把海浪和问候送往群星之间。",
            "光走了几千年才抵达地球，今晚抬头的人，恰好接住了它。",
            "直到飞船转身，我们才看见，所有远行都从那一抹蓝色出发。",
            "雨停之后，树叶把最后几滴水留给了风。",
            "有些路走得慢，才看得到巷口是从什么时候开始亮灯的。",
            "海面上那一小段亮光，够晚归的人认出方向。",
            "草稿里那些划掉的句子，也曾替我想清楚一件事。",
            "到了秋天，风会替那些来不及道别的叶子轻轻合上门。",
            "新的一页很轻，先写下一件今天想记住的事就好。",
        ),
    },
    "en": {
        "welcome": "Welcome to TiAN’s personal blog. Here I write about everyday life, save moments worth revisiting, and make room for projects in progress and the ideas, experiments, and small steps along the way.",
        "about": "Personal development notes, full-stack Python projects, and experiments with AI applications.",
        "quotes": (
            "When the first satellite flew beyond the atmosphere, we thought we would conquer the universe someday.",
            "We turned our telescopes toward deep space and caught light from when the universe was young.",
            "There is no wind on the Moon. Footprints from half a century ago still wait for the next visitor.",
            "A probe carries a record into the dark, sending ocean waves and greetings out among the stars.",
            "The light took thousands of years to reach Earth. Tonight, someone happens to look up and catch it.",
            "Only when the spacecraft turned did we see where every long journey began, on that little patch of blue.",
            "After the rain, the leaves save their last few drops for the wind.",
            "Walk slowly enough and you can catch the moment the lights come on at the end of the lane.",
            "A narrow strip of light on the sea is enough to guide someone home.",
            "Even the crossed-out lines in a draft helped me understand something.",
            "In autumn, the wind shuts the door gently for the leaves that never got to say goodbye.",
            "A new page weighs so little. Start with one thing you want to remember about today.",
        ),
    },
    "ja": {
        "welcome": "TiAN の個人ブログへようこそ。日々のことや、ふと思い返したくなる瞬間を綴っています。進行中のプロジェクトにも一ページを割いて、道すがらのひらめきや試行錯誤、小さな進展を書き留めます。",
        "about": "個人の開発ノート、Python のフルスタック開発、AI アプリケーションの実践を記録しています。",
        "quotes": (
            "最初の衛星が大気圏の外へ飛び立ったとき、私たちはいつか宇宙を征服すると信じていました。",
            "望遠鏡を宇宙のかなたに向けると、まだ若かった宇宙の光が届いた。",
            "月には風がない。半世紀前の足跡は、今も次の訪問者を待っている。",
            "探査機は一枚のレコードを乗せ、波の音とあいさつを星々の間へ運んでゆく。",
            "何千年も旅をした光が、今夜たまたま空を見上げた誰かの目に届く。",
            "宇宙船が振り向いて、ようやく気づいた。どんな遠い旅も、あの小さな青から始まった。",
            "雨がやんだあと、葉は最後のしずくを風に残しておく。",
            "ゆっくり歩けば、路地の先に灯りがともる瞬間にも出会える。",
            "海に伸びる細い光だけで、帰りの遅い人は方角を見つけられる。",
            "下書きで消した一行にも、私の考えをほどいてくれた言葉がある。",
            "秋になると、さよならを言いそびれた葉のために、風がそっと扉を閉める。",
            "まっさらなページは軽い。今日覚えておきたいことを、一つだけ書き留めよう。",
        ),
    },
}


def seed_site_copy(apps, schema_editor):
    SiteCopy = apps.get_model("content", "SiteCopy")
    for locale, copy in INITIAL_COPY.items():
        SiteCopy.objects.using(schema_editor.connection.alias).get_or_create(
            locale=locale,
            defaults={**copy, "quotes": "\n".join(copy["quotes"])},
        )


class Migration(migrations.Migration):
    dependencies = [("content", "0007_site_copy")]
    operations = [migrations.RunPython(seed_site_copy, migrations.RunPython.noop)]
