// @koodo-plugin {"key":"yijing.study","name":"学易之意义","version":"1.0.0","icon":"☯","order":10,"description":"学习易经的意义与价值"}

// 占卜测算主页固定插件：学习《易经》的意义与价值。
// 引文直引经典原文，标明出处，不臆造。
window.__KOODO_DIVINATION_PLUGIN__ = {
  manifest: {
    key: "yijing.study",
    name: "学易之意义",
    version: "1.0.0",
    icon: "☯",
    order: 10,
  },

  mount(container, api) {
    const { React, ReactDOM } = api;
    const h = React.createElement;

    // 学习易经的意义（经典原文 + 出处 + 白话阐释）
    const meanings = [
      {
        title: "明理——通晓天地之道",
        quote: "易与天地准，故能弥纶天地之道。",
        source: "《周易·系辞上传》",
        text: "易道与天地齐准，能普遍包络天地之道。学易可以通达宇宙人生之根本道理。",
      },
      {
        title: "修身——立身处世之本",
        quote: "天行健，君子以自强不息；地势坤，君子以厚德载物。",
        source: "《周易·乾卦·象传》《坤卦·象传》",
        text: "学易之旨，在效法天地，修养德性，自强不息、厚德载物。",
      },
      {
        title: "知变——通达变化之道",
        quote: "易，穷则变，变则通，通则久。",
        source: "《周易·系辞下传》",
        text: "易者变易也。学易可以明晓事物变化之规律，处变不惊、因时而动。",
      },
      {
        title: "明吉凶——趋吉避凶，重在修德",
        quote: "积善之家必有余庆，积不善之家必有余殃。",
        source: "《周易·坤卦·文言》",
        text: "易示人吉凶消长之道，然其根本在修德积善，非徒占断祸福。",
      },
      {
        title: "长智慧——开物成务，明辨是非",
        quote: "夫易，开物成务，冒天下之道，如斯而已者也。",
        source: "《周易·系辞上传》",
        text: "学易可以增长智慧，开物成务，明辨是非，成就事业。",
      },
    ];

    function YijingStudy() {
      return h(
        "div",
        { className: "yijing-study-app" },
        h("h2", { className: "yijing-title" }, (api.manifest.icon || "") + " " + api.manifest.name),
        h(
          "p",
          { className: "yijing-subtitle" },
          "《周易》为群经之首、大道之源。学易之意义，在于明理、修身、知变、明吉凶、长智慧。"
        ),
        meanings.map((m, i) =>
          h(
            "div",
            { className: "yijing-section", key: m.title },
            h("h3", { className: "yijing-h3" }, (i + 1) + ". " + m.title),
            h("blockquote", { className: "yijing-quote" }, "「" + m.quote + "」"),
            h("div", { className: "yijing-source" }, "—— " + m.source),
            h("div", { className: "yijing-text" }, m.text)
          )
        )
      );
    }

    const root = ReactDOM.createRoot(container);
    root.render(h(YijingStudy));
    return () => root.unmount();
  },
};
