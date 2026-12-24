// 台大研究所英文 (111–115 A/B 卷) 命題趨勢分析、文法必考公式與高分策略
window.NTU_STUDY_GUIDES = {
  examAnalysis: {
    overview: [
      { label: "涵蓋年份", value: "108–115 年", note: "共 16 份完整台大英文 A/B 卷" },
      { label: "總題數", value: "800 題", note: "每卷皆為 50 題單選，無倒扣" },
      { label: "核心難度", value: "C1 – C2", note: "約 TOEFL 100+ / GRE 核心詞頻" }
    ],
    trends: [
      {
        title: "1. 單字題（20%–40%）：台大上榜勝負手",
        body: "112A、115B 單字與片語佔比高達 40%，115A（商研）更將學術單字與填空拉到 32 題（64%）。命題極少考死背冷門怪字，而是考「語境精準度」與「形近／近義字辨析」（例如 ambivalent vs. ambiguous、stunt vs. stymie、relegate vs. delegate、substantiate vs. speculate）。"
      },
      {
        title: "2. 文法與句構（20%–30%）：固定考點重複率極高",
        body: "台大英文的文法題幾乎每年重複考相同核心結構：數量詞＋關係代名詞（neither of which / most of whom）、主詞動詞一致（Neither of + 複數名詞 + 單數動詞）、分詞構句（主動 V-ing vs. 被動 V-pp）、倒裝句（Not only / Seldom / Only when）、以及假設語氣與轉折連接詞。"
      },
      {
        title: "3. 克漏字（20%–40%）：邏輯轉折詞與固定搭配",
        body: "克漏字文章多取材自《The Economist》、《Scientific American》、科普與社會評論。約 45% 考上下文語意與轉折詞（however, conversely, consequently, notwithstanding），35% 考動詞與介系詞固定搭配，20% 考句構銜接。"
      },
      {
        title: "4. 閱讀測驗（10%–36%）與 115A 新制提醒",
        body: "114B 閱讀佔比高達 36%（5 篇 18 題）；115A（商研）大幅革新，取消傳統克漏字，改為「Academic Vocabulary + 深度學術推論閱讀 + Contextual Analysis（語境同義替換）」，考生務必同時訓練速度與長難句推論能力。"
      }
    ],
    highScoreSOP: [
      { step: "時間分配（100 分鐘考 50 題）", detail: "單字＋文法控制在 20 分鐘內（平均每題 40 秒內，不會就先標記跳過）；克漏字 25 分鐘；閱讀測驗留足 45 分鐘；最後 10 分鐘檢查劃卡與標記題。" },
      { step: "單字題三步秒殺法", detail: "① 先抓句中轉折/因果詞（Despite / Although / Rather than / Consequently）判斷空格正負評價；② 依詞性與搭配介系詞刪去一半選項；③ 用字首字根驗證剩餘選項。" },
      { step: "用 15 秒對戰練出「考場直覺」", detail: "真正在考場失分往往不是不會，而是前面單字文法想太久導致後面閱讀寫不完。建議每天打 2 場「10 題 / 15 秒」單字與文法對戰，強迫大腦建立反射速度。" },
      { step: "錯題本清零法（最有效提分）", detail: "考前兩週不要再盲目刷生字！專攻本 App 的「錯題本測驗」與「Level 2 台大高頻單字」，把 9 份考卷重複出現的 C1 核心字與干擾選項全部吃透，分數就能穩上 75–85+。" }
    ]
  },
  grammarGuides: [
    {
      id: "g1",
      title: "數量詞＋關係代名詞 (Quantifier + of which / whom)",
      freq: "極高頻",
      formula: "主句, + some / both / neither / most / none + of + which (物) / whom (人) + V",
      trap: "逗號後面若沒有連接詞 and/but，絕不能用 neither of them，必須改用關係代名詞 neither of which！",
      example: "Mary got two job offers, neither of which she accepted. (112A Q12)"
    },
    {
      id: "g2",
      title: "主詞與動詞一致性 (Subject-Verb Agreement)",
      freq: "極高頻",
      formula: "Neither / Each / Either + of + 複數名詞 → 正式學術英文接「單數動詞」；A number of → 複數動詞；The number of → 單數動詞",
      trap: "小心主詞和動詞中間夾著很長的介系詞片語或同位語，先把修飾語括號刪除，找出真正主詞！",
      example: "Neither of the students knows that Agatha Christie and Thomas Edison were dyslexic. (112A Q14)"
    },
    {
      id: "g3",
      title: "不及物動詞無被動 (Intransitive Verbs)",
      freq: "高頻",
      formula: "occur / happen / take place / arise / emerge / consist of / belong to / disappear → 絕對沒有被動語態！",
      trap: "選項常出現 was occurred / was happened / is consisted of，看到直接秒刪。",
      example: "An earthquake occurred last night. (不可寫 was occurred, 112A Q15)"
    },
    {
      id: "g4",
      title: "分詞構句：主動 V-ing vs. 被動 V-pp",
      freq: "極高頻",
      formula: "句首分詞修飾「主句的主詞」：主詞主動做 → V-ing；主詞被動承受 → V-pp (如 Renowned for / Faced with / Driven by)",
      trap: "檢查逗號後的主詞！若逗號後是 Argentina，則句首要用 Renowned for（以……聞名，被動）。",
      example: "Renowned for its tough, gaucho-style leather, Argentina is the perfect place to buy gloves. (111A Q4)"
    },
    {
      id: "g5",
      title: "否定副詞置句首之倒裝 (Negative Inversion)",
      freq: "高頻",
      formula: "Not only / Never / Seldom / Rarely / Little / Hardly / Only after + 助動詞 (do/did/has/can) + S + V",
      trap: "Only + 副詞子句放句首時，倒裝發生在「主要子句」，不是副詞子句！",
      example: "Seldom have researchers observed such a rapid shift in public opinion."
    },
    {
      id: "g6",
      title: "表「建議、要求、必要」之假設語氣 (Subjunctive)",
      freq: "高頻",
      formula: "insist / suggest / recommend / demand / urge / essential / imperative + that + S + (should) + 原形動詞 V",
      trap: "即使主詞是第三人稱單數（he/she/it）或過去式，that 子句中仍用原形動詞（或 be + V-pp）。",
      example: "The committee recommended that every statistic be scrutinized carefully."
    },
    {
      id: "g7",
      title: "介系詞 vs. 連接詞（Despite vs. Although）",
      freq: "極高頻",
      formula: "Despite / In spite of / Regardless of / Because of + 名詞(片語)；Although / Even though / Whereas / Because + 完整子句 (S + V)",
      trap: "考題最愛考 despite the fact that + S + V（缺 that 則錯！）以及 despite + V-ing。",
      example: "Despite being excited by the opportunity, Lena felt ambivalent about leaving. (115B Q1)"
    },
    {
      id: "g8",
      title: "be to + V 表預定／安排（過去未實現）",
      freq: "中高頻",
      formula: "was / were to + V 表示「原本預定要做某事」（常與突發事件搭配）",
      trap: "與被動 was started 混淆！主詞是人「開始新工作」為主動，用 was to start。",
      example: "Henry got sick the day he was to start his new job. (112A Q13)"
    },
    {
      id: "g9",
      title: "特定動詞接動名詞 V-ing vs. 不定詞 to V",
      freq: "高頻",
      formula: "deny / admit / avoid / resist / postpone / anticipate / appreciate + V-ing；compel / urge / enable + O + to V",
      trap: "deny doing sth（否認做過）、be reluctant to do sth（不情願做）是台大必考搭配。",
      example: "He denied doing anything wrong. (112A Q11)"
    },
    {
      id: "g10",
      title: "語氣轉折與邏輯連接副詞",
      freq: "極高頻",
      formula: "讓步：nevertheless, nonetheless, notwithstanding；因果：consequently, hence, thereby；對比：conversely, whereas, in contrast",
      trap: "therefore / however 是「副詞」，不能單獨用逗號連接兩個完整句子（須用分號 ; however,）。",
      example: "In the sense that（就……意義而言）可接完整子句解釋前文論點。(112A Q18)"
    }
  ]
};
