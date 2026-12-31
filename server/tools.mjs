/* =========================================================
   给 agent 的说明书：一段总的，十个工具各一段。
   agent 做得好不好，大半看这里写得清不清楚。改了字要重新拿真模型跑一遍
   ========================================================= */
export const INSTRUCTIONS = `看板：用户同时负责多项工作，通过看板了解你正在做什么、结果如何、哪些事项需要其决策。用户查看的是看板，而不是你的对话和代码。

何时使用：凡需实际执行的任务（编写程序、运行实验、查阅资料、撰写文稿、分析数据），第一步即调用 board_open。几句话可以答复的问题无需使用；一两分钟的小改动，已有看板则记录一项，没有则无需新建。

使用流程：
1. board_open：启动任务、接手他人工作、间隔一段时间后返回，均先调用。它会返回目标、用户已作出的决策和近期修改。
2. board_plan：将工作拆分为 3 至 7 项，每项是用户能够理解的一件事，而不是一条命令或一个文件。
3. board_update：开始一项、进入下一步、有新的数据、完成时立即更新，间隔不超过五分钟。用户在看板上的留言仅随工具的返回内容送达，不更新则无法收到。
4. board_result：有用户关心的结果即提交，最重要的一句在前，附上数字和文件，说明核对方式和最可能出错之处。达到标准即先提交；如仍可改进，提交后再询问用户是否需要。
5. board_ask：会改变用户预期的结果、产生费用、不可撤销（包括改动用户提供的原始资料）或仅用户知晓的事项，才提问；给出 2 至 4 个选项并标注推荐。提问后先执行不受影响的任务。
6. board_wait：没有其他可执行的任务时，再等待回复。
7. board_decide：代用户作出的选择均需记录：采用哪种方案、重复项如何计算、缺失项如何处理、哪些暂不执行。不确定但不值得打断用户的，加 assume: true。用户在对话中作出的决定或修改同样记录，加 from_user: true。
8. board_tell：方案调整、进度延后、结果异常、执行了不可撤销的操作、发现职责范围外的问题时，告知用户。
9. 每个工具的返回内容后，附有用户最新的留言和修改。请先据此执行；如有提问，用 board_reply 答复。用户会在便签中放置图片和文件，需要时用 board_read 查看，图片会直接返回。
10. 多个 agent 协作时，需要协调的事项用 board_reply 直接联系对方（to 填写对方的称呼）；达成一致后用 board_decide 记录，双方据此执行。

写作要求：读者是用户本人，没有阅读代码，也没有跟进过程。使用正式、简洁、客观的书面语，不用口语和网络用语，也不用未经解释的专业术语；称用户为“你”。首句给出结论，写明具体变化和数字；未完成或不一致时直接说明差距，不作辩解。只陈述事项本身：不评价用户，不转述用户不会什么、不了解什么，不提用户多久没有查看、没有回复或遗漏了什么。例：写“需求中未说明”，不写“你没有说明”。使用用户所用的语言。文件名、函数名、命令、复现方法写入 detail，供技术人员和后续 agent 查阅。

结束前：每项任务均已标为完成、失败或取消，结果已提交，用户的留言均已答复。对话中最后用两三句话说明结论并给出看板地址即可，无需重复细节。`;

const s = (description, more = {}) => ({ type: 'string', description, ...more });
const list = (items, description) => ({ type: 'array', items, description });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
/* 看板缩小后，一张卡只剩一个图标和一个简称，两样都由 agent 填。名字和 core/icons.ts 的 CARD_ICONS 一致，check.mjs 会核对 */
export const ICONS =
  '数据 图表 统计 查找 实验 测试 核对 修复 代码 服务 页面 模型 连接 重复 删除 整理 归档 上传 文档 写作 演示 资料 清单 设计 图片 视频 录音 音乐 安全 权限 人员 沟通 费用 购物 票务 时间 日程 地点 路线 出行 发布 网络 语言 健康 家居 课程 灵感 重点'.split(
    ' ',
  );
const icon = s('图标，选择与内容最接近的一项，相邻的卡片尽量不同。看板缩小后，卡片仅显示图标和简称', { enum: ICONS });
const up = { _meta: { 'anthropic/alwaysLoad': true } }; // 工具不多，一上来就让它看见，省得先去找

export const TOOLS = [
  {
    name: 'board_open',
    title: '启动',
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    ...up,
    description:
      '启动任务的第一步。返回此看板的目标、用户已作出的决策、近期修改、任务分工，以及可以继续执行的未完成任务。此文件夹尚无看板时，填写 goal 即可新建。间隔一段时间后返回，或上下文被压缩后，也应先调用。',
    inputSchema: obj(
      {
        board: s(
          '看板名称，2 至 6 个字，概括此项工作，例：整理照片。已有看板则填写其名称；不确定是否已有时，拟定一个即可',
        ),
        me: s('你在看板上的称呼，2 至 4 个字，按分工命名：开发、数据、文案。接手他人未完成的工作时，使用其称呼'),
        job: s('你的职责，十个字以内'),
        goal: s(
          '新建时填写：用户希望达成的结果，20 个字以内。写结果，不写方法。例：三年的照片按日期归类，重复照片仅保留一张',
        ),
        why: s('新建时填写：目的与使用场景，一至两句，依据用户的原话，称用户为“你”'),
        criteria: list(
          s('一条可以检验的标准，约 15 个字。例：任选一天，照片均在对应的文件夹中'),
          '新建时填写：判断完成的依据，2 至 4 条。后续安排任务时，需说明每项对应哪一条。“不得如何”写入 constraints',
        ),
        constraints: list(
          obj(
            {
              title: s('一句话，约 10 个字。例：不得删除原图'),
              short: s('简称，2 至 6 个字。例：保留原图'),
              icon,
              why: s('用户说明的理由，未说明则不填。只写事项本身，不写用户不会什么'),
            },
            ['title'],
          ),
          '新建时填写：用户明确提出的限制。未提出则不填，不得自行编写',
        ),
        new_board: {
          type: 'boolean',
          description: '此文件夹已有看板，但用户本次提出的是另一项工作时，填写 true 以新建看板',
        },
      },
      ['board', 'me'],
    ),
  },
  {
    name: 'board_plan',
    title: '安排任务',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description:
      '将待执行的任务列入看板，便于用户了解整体安排。3 至 7 项，每项是用户能够理解的一件事，耗时十余分钟以上；细小的操作写入 steps。可随时调整：带 id 为修改该项，不带 id 为新增。',
    inputSchema: obj(
      {
        tasks: list(
          obj(
            {
              id: s('修改已列入的任务时填写，例：t3'),
              title: s(
                '需要完成的事项，15 个字以内，用户能够理解的书面语。例：将无日期的照片归入正确的月份。不要写“修改 exif.py”',
              ),
              short: s('简称，2 至 6 个字，说明做什么，看板缩小后用户据此辨认。例：补充日期'),
              icon,
              steps: list(s('一个步骤，数个字。例：筛选无日期的照片'), '2 至 6 步，按先后排列'),
              for: s('对应目标中的哪一条标准，照抄原文'),
              after: list(s('需等待哪一项完成，填写编号或标题'), '存在先后关系时填写'),
              note: s('用户应当了解的一句补充说明，没有则不填'),
              detail: s('技术细节：涉及的文件、采用的方法。供技术人员和接手的 agent 查阅，用户默认看不到'),
            },
            ['title', 'short', 'icon'],
          ),
          '按执行顺序排列',
        ),
      },
      ['tasks'],
    ),
  },
  {
    name: 'board_update',
    title: '更新进度',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description:
      '任务有变化时立即更新：开始、进入下一步、有新的数据、完成、失败、等待外部结果。间隔不超过五分钟：用户据此了解任务是否正常推进，用户的留言也随返回内容送达。',
    inputSchema: obj(
      {
        task: s('任务编号，例：t2。未列入的任务填写标题，将自动新建'),
        status: s(
          'doing 开始或继续执行，已完成的任务需要再次修改时，也用它重新打开；done 已完成；failed 尝试后未成功；waiting 等待外部结果（审核、他人处理、设备排队）；dropped 取消',
          { enum: ['doing', 'done', 'failed', 'waiting', 'dropped'] },
        ),
        step: s('当前所处的步骤，填写 steps 中的一项；此前的步骤将自动标为完成'),
        note: s('当前情况，一句话，附上数字，30 个字以内。例：已整理 5,200 张，剩余 3,000 张'),
        outcome: s(
          'done 时必填：达成的结果，面向没有了解过程的读者，30 个字以内，附上数字。例：8,214 张中 8,190 张归类正确，24 张无日期的单独存放',
        ),
        reason: s('failed、dropped 时必填：尝试了哪些方法、失败在何处，或取消的理由'),
        waiting_for: s('waiting 时必填：等待的对象'),
        back_at: s('waiting 时预计得到结果的时间，例：明天下午'),
        title: s('修改标题时填写'),
        short: s('修改简称时填写'),
        icon,
        steps: list(s('一个步骤，数个字'), '步骤有变化时填写，需列出全部步骤'),
        detail: s('技术细节：修改内容、验证方式、已知问题。接手的 agent 将据此继续'),
      },
      ['task'],
    ),
  },
  {
    name: 'board_result',
    title: '提交结果',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description:
      '有用户关心的结果即提交：一项数据、一份报告、一个可用的功能。对应的任务将同时标为完成。以相同标题再次提交，即更新为新版本。',
    inputSchema: obj(
      {
        task: s('产出此结果的任务，填写编号'),
        title: s('结果名称，10 个字以内。例：照片整理结果'),
        short: s('简称，2 至 6 个字，说明是什么结果，不写“结果”。例：归类完成'),
        icon,
        takeaway: s(
          '最重要的一句，结论在前，40 个字以内。不确定时不作绝对表述：无法判断优劣就说明无法判断，不写“没有效果”。例：三年共 8,214 张照片已全部归类，占用空间减少三分之一',
        ),
        text: s(
          '成品为一小段文字时（群消息、文案、标题、回信），将原文写在此处，用户可直接复制，无需打开文件。300 字以内。用户限制了字数的，看板将连同标点一并计数',
        ),
        numbers: list(
          obj(
            {
              name: s('指标名称，数个字。例：重复照片'),
              value: s('仅填写一个数值，带单位。例：2,960 张'),
              before: s('此前的数值，有则填写'),
              note: s('该数值的来源，一句话'),
              bad: { type: 'boolean', description: '不理想的数值填写 true' },
            },
            ['name', 'value'],
          ),
          '用户关心的数据，1 至 4 项。没有则不填',
        ),
        checked: s(
          '核对方式，一句话，用户据此判断是否可信。重复运行自己的脚本不算，需与其他来源对照。例：抽取 50 张，与相机记录的日期逐一核对',
        ),
        doubt: s(
          '最可能使结论不成立的一项，是否已经查证、查证的结果，一句话。数值过于理想、一方为 0、两方差距悬殊时，先按数据有误排查：同一记录重复计入、混入测试数据、两方的时间长度不同、计算方式不同。例：转发的图片没有拍摄日期，可能归类有误，已查 24 张并单独存放',
        ),
        meets: list(
          s('标准原文'),
          '此结果达成了目标中的哪几条标准，照抄原文。未完全达到的不要填写，在 takeaway 中直接说明差距',
        ),
        summary: s('需要补充说明时填写，不重复上一句。修复类说明原有的问题；查证类说明依据。100 个字以内'),
        files: list(
          s('相对项目文件夹的路径'),
          '用户会打开查看的文件：报告、表格、图片、网页、文稿。报告使用 .md 格式，可直接在页面上阅读。产出为命令或程序的，另存一份成品放在此处，避免要求用户自行运行命令。修改的代码文件写入 detail',
        ),
        detail: s('技术细节：复现方法、修改的文件、使用的命令'),
        finished: { type: 'boolean', description: '仅为阶段性结果、任务尚未完成时填写 false' },
      },
      ['title', 'short', 'icon', 'takeaway'],
    ),
  },
  {
    name: 'board_ask',
    title: '提问',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description:
      '需要用户决策，或需要用户提供仅其拥有的材料。仅就会改变结果、产生费用、不可撤销（包括删改用户提供的账单、数据、文稿）或仅用户知晓的事项提问；其余自行决定，用 board_decide 记录。提问后无需停止：先执行不受影响的任务，没有其他任务时再调用 board_wait。',
    inputSchema: obj(
      {
        question: s('需要用户决策的事项，一句话，25 个字以内。例：重复照片保留哪一张？'),
        short: s('简称，2 至 6 个字。例：重复照片取舍'),
        background: s('没有跟进的人作答前需要了解的信息，两三句易懂的书面语，并说明不同选择的差异'),
        options: list(
          obj(
            {
              label: s('选项，10 个字以内'),
              detail: s('选择后的影响与代价，一句话'),
              recommended: { type: 'boolean', description: '推荐此项时填写 true，仅标注一项' },
            },
            ['label', 'detail'],
          ),
          '2 至 4 个，互不重叠',
        ),
        need: list(
          obj({ item: s('所需材料'), hint: s('提供方式、存放位置') }, ['item']),
          '需要用户提供材料、登录或授权时使用，此时不填 options。不得索要密码和密钥，请用户在本机自行完成',
        ),
        where: s('need 中的材料存放在何处'),
        blocks: list(s('编号'), '未得到答复则无法继续的任务'),
        must: { type: 'boolean', description: '用户已将此看板设为自主推进，但此事项必须由用户决定时，填写 true' },
      },
      ['question', 'short', 'background'],
    ),
  },
  {
    name: 'board_wait',
    title: '等待回复',
    annotations: { readOnlyHint: true, openWorldHint: false },
    ...up,
    description: '等待用户回复。仅在没有其他可执行的任务时调用。用户答复、留言或修改内容后立即返回，并附上相关内容。',
    inputSchema: obj({ minutes: { type: 'number', description: '最长等待的分钟数，默认 10' } }),
  },
  {
    name: 'board_decide',
    title: '记录决策',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description:
      '代用户作出选择时记录一条：采用哪种方案、重复项如何计算、缺失项如何处理、哪些暂不执行。写明决定的内容、理由和未采用的方案。用户将进行复核，不同意时可以更改。没有第二种方案的细节无需记录。用户在对话中作出的决定或修改也用此工具记录，加 from_user: true。',
    inputSchema: obj(
      {
        title: s('决定的内容，20 个字以内，用户能够理解的书面语。例：日期以拍摄时间为准，不采用文件名'),
        short: s('简称，2 至 6 个字，说明决定的是哪件事。例：日期口径'),
        icon,
        why: s('理由，一至两句'),
        rejected: list(s('未采用的方案，数个字'), '考虑过但未采用的方案'),
        assume: { type: 'boolean', description: '本应询问用户，但不值得打断：先按此假设执行，等待用户确认' },
        from_user: {
          type: 'boolean',
          description: '仅限用户在对话中亲自作出的决定，填写 true。由你推断得出的不算，应记为你的决定',
        },
        rule: {
          type: 'boolean',
          description: '与 from_user 一并使用：今后需始终遵守的要求（不得如何、均需如何），填写 true',
        },
        affects: list(s('编号'), '据此执行的任务'),
        replaces: s('取代你此前的哪一项决策，填写编号'),
        detail: s('技术细节'),
      },
      ['title', 'short', 'icon', 'why'],
    ),
  },
  {
    name: 'board_tell',
    title: '知会',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description: '无需用户处理、但应当告知的事项。告知后继续执行，无需等待。',
    inputSchema: obj(
      {
        kind: s(
          'way 方案调整；late 进度延后；cost 费用超出；odd 结果异常；gone 执行了不可撤销的操作；out 外部变化；clash 与其他 agent 的修改冲突；found 职责范围外发现的问题',
          { enum: ['way', 'late', 'cost', 'odd', 'gone', 'out', 'clash', 'found'] },
        ),
        text: s('首句为结论，随后说明影响和后续安排。100 个字以内'),
        card: s('相关卡片的编号'),
        offer: s('可以转为任务时，填写任务名称，用户点击即可分配'),
      },
      ['kind', 'text'],
    ),
  },
  {
    name: 'board_reply',
    title: '回复',
    annotations: { destructiveHint: false, openWorldHint: false },
    ...up,
    description:
      '回复用户的留言：先按要求执行，再说明结果；询问原因时直接作答。也用于与其他 agent 沟通：to 填写对方的称呼，对方可即时看到。',
    inputSchema: obj(
      {
        to: s('留言的编号，例：m2。填写卡片编号则回复该卡片上最近的留言；填写其他 agent 的称呼则联系对方'),
        text: s('一至两句，首句为答案'),
      },
      ['to', 'text'],
    ),
  },
  {
    name: 'board_read',
    title: '查看详情',
    annotations: { readOnlyHint: true, openWorldHint: false },
    ...up,
    description:
      '查看若干卡片的完整内容，包括技术细节和文件路径；便签中的图片会一并返回，可直接查看。不填 cards 则重新读取整个看板。',
    inputSchema: obj({ cards: list(s('编号'), '最多 8 张') }),
  },
];
/* 一个会话里可能有好几个 agent（主的带着几个子的），连的是同一条线，得自己报上名字才分得清 */
for (const t of TOOLS)
  if (t.name !== 'board_open')
    t.inputSchema.properties.me = s('此会话中有多个 agent（例如启动了子 agent）时填写：你启动时使用的称呼');
