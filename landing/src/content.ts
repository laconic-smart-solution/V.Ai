/** Everything the page says, in each language. Facts here describe the app as it is today. */
export const LANGS = ['en', 'zh-CN', 'zh-TW'] as const
export type Lang = (typeof LANGS)[number]

export const PATHS: Record<Lang, string> = { en: '/', 'zh-CN': '/zh/', 'zh-TW': '/zh-tw/' }
export const LANG_LABELS: Record<Lang, string> = { en: 'English', 'zh-CN': '简体中文', 'zh-TW': '繁體中文' }

export function langFromPath(path: string): Lang {
  if (/^\/zh-tw(\/|$)/i.test(path)) return 'zh-TW'
  return /^\/zh(\/|$)/i.test(path) ? 'zh-CN' : 'en'
}

type Item = { title: string; body: string }
type Mode = { name: string; hint: string }

export type Content = {
  meta: { title: string; description: string }
  skip: string
  nav: { rules: string; schedule: string; pricing: string; faq: string; main: string; open: string; close: string; language: string }
  cta: string
  ctaMissing: string
  hero: { title: string[]; body: string; proof: string; browser: string }
  demo: {
    label: string; hint: string; sample: string; session: string; place: string; ask: string; read: string; found: string
    edited: string; changes: string; command: string; risky: string; deny: string; allow: string; running: string
    passed: string; ready: string; denyTest: string; pushed: string; denyPush: string; replay: string; input: string; mode: string
  }
  shift: { title: string; before: string; beforeItems: string[]; after: string; afterItems: string[] }
  rules: {
    title: string; body: string; legend: string; modes: [Mode, Mode, Mode]
    read: string; edit: string; states: { run: string; ask: string; block: string }; note: string
  }
  tagline: string
  schedule: { title: string; body: string; points: string[]; alt: string }
  places: { title: string; computer: Item & { points: string[] }; cloud: Item & { points: string[] } }
  tools: { title: string; items: Item[] }
  steps: { title: string; items: [Item, Item, Item] }
  team: { title: string; body: string; items: Item[]; alt: string }
  pricing: {
    title: string; body: string; period: string; link: string
    plans: { id: string; name: string; detail: string }[]
    credit: Item
  }
  faq: { title: string; items: { q: string; a: string }[] }
  final: { title: string[]; body: string }
  footer: { about: string; product: string; help: string; guide: string; signIn: string; plans: string; download: string; privacy: string; terms: string; trademark: string }
  missing: { title: string; body: string; back: string }
}

const en: Content = {
  meta: {
    title: 'C2U: Claude writes the code, you approve the commands',
    description:
      'C2U is a desktop app where Claude reads your project, edits files and runs commands on your own computer. You approve commands before they run. For Windows, Mac and Linux.',
  },
  skip: 'Skip to content',
  nav: {
    rules: 'Control', schedule: 'Schedule', pricing: 'Pricing', faq: 'Questions',
    main: 'Main', open: 'Open menu', close: 'Close menu', language: 'Language',
  },
  cta: 'Download C2U',
  ctaMissing: 'The download address is not set yet',
  hero: {
    title: ['Claude writes the code.', 'You approve the commands.'],
    body: 'C2U puts Claude inside your project. It reads the files, fixes the bug and runs the tests on your own computer, and stops to ask you before a command that matters.',
    proof: 'Runs Claude Opus 5.6, Sonnet 5.6 and Haiku 5.5. For Windows, Mac and Linux.',
    browser: 'Use it in the browser',
  },
  demo: {
    label: 'Try the approval step',
    hint: 'Try it: answer Claude and see what happens.',
    sample: 'A recorded example with a sample project. No model is running.',
    session: 'Fix the invoice total', place: 'This computer',
    ask: 'Orders with a discount show the wrong total on the invoice. Find out why and fix it.',
    read: 'Read 3 files',
    found: 'The discount is taken off after the total is rounded, so some invoices are one cent out. I moved it before the rounding.',
    edited: 'Edited', changes: 'Changes',
    command: 'Allow Claude to run this command?',
    risky: 'This can delete files, change history or affect things outside this project.',
    deny: 'Deny', allow: 'Allow once', running: 'Running',
    passed: '42 tests passed',
    ready: 'The fix works and all tests pass. Shall I push the branch?',
    denyTest: 'OK, I did not run the tests. The edit is in src/invoice.ts for you to check.',
    pushed: 'Pushed. The branch is ready for a pull request.',
    denyPush: 'OK, nothing was pushed. The fix stays on this computer.',
    replay: 'Play it again', input: 'Ask anything', mode: 'Ask permissions',
  },
  shift: {
    title: 'Stop carrying code to a chat window',
    before: 'With a normal chat',
    beforeItems: ['Copy the file', 'Explain the rest of the project', 'Paste the answer back', 'Run it, copy the error, start again'],
    after: 'With C2U',
    afterItems: ['Choose the project folder', 'Say what you want', 'Approve the commands', 'Review the finished change'],
  },
  rules: {
    title: 'You decide how far Claude can go',
    body: 'Pick a mode for each chat and change it at any time. Switch between them here to see what happens to real commands.',
    legend: 'Permission mode',
    modes: [
      { name: 'Ask permissions', hint: 'Edits files and looks around freely. Asks before other commands.' },
      { name: 'Plan', hint: 'Only reads and plans. Nothing is changed.' },
      { name: 'Auto', hint: 'Never asks. Blocked actions stay blocked.' },
    ],
    read: 'Read and search files', edit: 'Edit files in the project',
    states: { run: 'Runs', ask: 'Asks you', block: 'Blocked' },
    note: 'These are the rules for chats on your own computer. In the cloud, common test commands also run without asking.',
  },
  tagline: 'Give Claude the boring half of the job. Keep the decisions, the review and the last word for yourself.',
  schedule: {
    title: 'Work that is ready when you sit down',
    body: 'Save a task once and Claude runs it every hour, every day, on weekdays or once a week. The result waits for you as a normal chat.',
    points: [
      'Summarize yesterday’s changes every weekday at 09:00',
      'Run the tests on Monday and explain what fails',
      'Draft the release notes on Friday',
    ],
    alt: 'The Scheduled page in C2U with three saved tasks and their last results',
  },
  places: {
    title: 'Your computer or the cloud, in one app',
    computer: {
      title: 'On this computer', body: 'Claude works in the folder you choose, with the tools you already have installed.',
      points: ['Your own files, terminal and git', 'Tasks on a schedule', 'Windows, Mac and Linux'],
    },
    cloud: {
      title: 'In the cloud', body: 'Claude works on the server, in a workspace that belongs to you.',
      points: ['Open it from any browser', 'Keeps working after you close the tab', 'Link a GitHub repository'],
    },
  },
  tools: {
    title: 'The whole project in one window',
    items: [
      { title: 'Editor', body: 'Open files in tabs and change them yourself, next to the chat.' },
      { title: 'Terminal', body: 'Run your own commands in the project folder.' },
      { title: 'Git', body: 'See every change, commit it, push it and open a pull request.' },
      { title: 'Files and photos', body: 'Attach a screenshot or a document and ask about it.' },
      { title: 'Plugins', body: 'Connect other services to Claude through MCP servers.' },
      { title: 'Three models', body: 'Choose Opus, Sonnet or Haiku for each chat, and switch when the work changes.' },
    ],
  },
  steps: {
    title: 'From download to first fix',
    items: [
      { title: 'Install and register', body: 'Download the app and create an account. An administrator then approves Claude access and adds the Claude key for it.' },
      { title: 'Choose a folder', body: 'Point C2U at a project on your computer, or start one in the cloud.' },
      { title: 'Say what you want', body: 'Write it as you would to a colleague. Claude shows its steps and asks when it needs you.' },
    ],
  },
  team: {
    title: 'Made to be run by an organisation',
    body: 'One place to add people, give them credit and see what the work costs.',
    items: [
      { title: 'People and departments', body: 'Create accounts, set roles and decide who can use Claude.' },
      { title: 'Usage', body: 'Tokens and estimated cost for each person and each model.' },
      { title: 'Audit log', body: 'A record of sign ins, commands and approvals, without the text of the chats.' },
    ],
    alt: 'The usage page in C2U with the credit balance, the cost today and a daily chart',
  },
  pricing: {
    title: 'A plan for the month, credit for the work',
    body: 'Choose a plan for 30 days, then top up credit for the work Claude does.',
    period: 'for 30 days', link: 'See plans and prices',
    plans: [
      { id: 'personal', name: 'Personal', detail: 'One person, in their own workspace.' },
      { id: 'studio', name: 'Studio', detail: 'Daily work on this computer, with Claude Opus 5.6.' },
      { id: 'office', name: 'Office', detail: 'A group, with administration, backups and an audit log.' },
    ],
    credit: {
      title: 'Credit stops at zero',
      body: 'When your credit runs out, Claude stops and waits for a top up.',
    },
  },
  faq: {
    title: 'Questions people ask first',
    items: [
      { q: 'What is C2U?', a: 'C2U is an app for working on code with Claude. Claude can read your project, change files and run commands, and you approve the commands that need it. It runs as a desktop app and in the browser.' },
      { q: 'Does Claude change files without asking?', a: 'In the normal mode Claude edits project files without asking and asks before most commands. Choose Plan if you want it to read and suggest only. Every edit is listed under Changes, so you can review it.' },
      { q: 'Does my code leave my computer?', a: 'The files stay on your computer. The parts Claude reads are sent through the C2U server to the model, and the chat is saved in your history. Do not open a folder with content you may not share.' },
      { q: 'Can Claude damage my computer?', a: 'Commands that format disks, change the registry or ask for administrator rights are always blocked. Deleting files and pushing code need your approval, except in Auto mode, where Claude does not ask.' },
      { q: 'Which computers does it run on?', a: 'Windows, Mac and Linux. On a phone or a shared computer you can open C2U in the browser and use the cloud workspace.' },
      { q: 'Why does Windows or Mac show a warning when I install it?', a: 'The installers are not signed yet, so the system warns you the first time. The installation guide shows each step with pictures.' },
      { q: 'How much does it cost?', a: 'A plan covers 30 days, and the work Claude does is paid from credit that you top up. The pricing page always shows the current prices.' },
      { q: 'Do scheduled tasks run while my computer is off?', a: 'No. They run while the computer is awake and C2U is open, also in the tray. If a run was missed, it starts once when you open C2U again.' },
    ],
  },
  final: {
    title: ['Your next bug fix', 'is one sentence away.'],
    body: 'Install C2U, choose a folder and tell Claude what is wrong.',
  },
  footer: {
    about: 'Claude in your project, with you in charge.',
    product: 'Product', help: 'Help', guide: 'Installation guide', signIn: 'Open in the browser', plans: 'Plans and prices',
    download: 'Download', privacy: 'Privacy policy', terms: 'Terms',
    trademark: 'C2U is an independent product and is not made by Anthropic. Claude is a trademark of Anthropic.',
  },
  missing: { title: 'This page does not exist', body: 'The address may be old or mistyped.', back: 'Go to the start page' },
}

const zhCN: Content = {
  meta: {
    title: 'C2U：Claude 写代码，你来批准命令',
    description: 'C2U 是一款桌面应用。Claude 在你自己的电脑上读取项目、修改文件、运行命令，运行前由你批准。支持 Windows、Mac 和 Linux。',
  },
  skip: '跳到正文',
  nav: { rules: '权限', schedule: '定时任务', pricing: '价格', faq: '常见问题', main: '主导航', open: '打开菜单', close: '关闭菜单', language: '语言' },
  cta: '下载 C2U',
  ctaMissing: '尚未设置下载地址',
  hero: {
    title: ['Claude 写代码，', '你来批准命令。'],
    body: 'C2U 让 Claude 直接进入你的项目。它在你自己的电脑上读文件、修问题、跑测试，遇到重要的命令会先停下来问你。',
    proof: '可使用 Claude Opus 5.6、Sonnet 5.6 和 Haiku 5.5。支持 Windows、Mac 和 Linux。',
    browser: '在浏览器中使用',
  },
  demo: {
    label: '试试批准步骤', hint: '这个演示可以操作。回答 Claude，看看会发生什么。', sample: '这是使用示例项目的预录演示，没有运行模型。',
    session: '修复发票总额', place: '这台电脑',
    ask: '有折扣的订单，发票上的总额不对。找出原因并修好。',
    read: '读取了 3 个文件',
    found: '折扣是在总额四舍五入之后才减去的，所以有些发票会差一分钱。我把它移到了四舍五入之前。',
    edited: '已编辑', changes: '更改',
    command: '允许 Claude 运行此命令吗？', risky: '此操作可能删除文件、更改历史记录或影响项目以外的内容。',
    deny: '拒绝', allow: '允许一次', running: '正在运行',
    passed: '42 个测试通过', ready: '修复有效，测试全部通过。要推送这个分支吗？',
    denyTest: '好的，我没有运行测试。修改在 src/invoice.ts 中，你可以自己检查。',
    pushed: '已推送。可以为这个分支创建拉取请求了。', denyPush: '好的，没有推送任何内容。修复保留在这台电脑上。',
    replay: '再试一次', input: '随便问', mode: '询问权限',
  },
  shift: {
    title: '不用再把代码搬进聊天窗口',
    before: '使用普通聊天', beforeItems: ['复制文件', '解释项目的其他部分', '把答案粘贴回去', '运行，复制报错，再来一遍'],
    after: '使用 C2U', afterItems: ['选择项目文件夹', '说出你的要求', '批准命令', '检查完成的修改'],
  },
  rules: {
    title: 'Claude 能做多少，由你决定',
    body: '每个对话都可以选择模式，并随时更改。在这里切换，看看真实命令会怎样处理。',
    legend: '权限模式',
    modes: [
      { name: '询问权限', hint: '可自由编辑和查看文件，运行其他命令前会询问。' },
      { name: '计划', hint: '只读取和制定计划，不做任何更改。' },
      { name: '自动', hint: '从不询问。被禁止的操作仍然禁止。' },
    ],
    read: '读取和搜索文件', edit: '编辑项目中的文件',
    states: { run: '直接运行', ask: '先问你', block: '禁止' },
    note: '以上是在你自己电脑上对话时的规则。在云端，常见的测试命令也会直接运行。',
  },
  tagline: '把枯燥的那一半交给 Claude。决定、检查和最后一句话，留给你自己。',
  schedule: {
    title: '坐下来的时候，结果已经准备好了',
    body: '任务只需保存一次，Claude 就会每小时、每天、工作日或每周运行。结果会像普通对话一样等着你。',
    points: ['每个工作日 09:00 总结前一天的更改', '每周一运行测试，并解释哪些失败了', '每周五起草发布说明'],
    alt: 'C2U 的定时任务页面，显示三个已保存的任务和最近的结果',
  },
  places: {
    title: '你的电脑或云端，都在一个应用里',
    computer: { title: '在这台电脑上', body: 'Claude 在你选择的文件夹里工作，使用你已经安装的工具。', points: ['你自己的文件、终端和 git', '定时任务', 'Windows、Mac 和 Linux'] },
    cloud: { title: '在云端', body: 'Claude 在服务器上工作，使用只属于你的工作区。', points: ['任何浏览器都能打开', '关闭标签页后继续工作', '可关联 GitHub 仓库'] },
  },
  tools: {
    title: '整个项目，一个窗口',
    items: [
      { title: '编辑器', body: '在对话旁边用标签页打开文件，自己动手修改。' },
      { title: '终端', body: '在项目文件夹里运行你自己的命令。' },
      { title: 'Git', body: '查看每一处更改，提交、推送并创建拉取请求。' },
      { title: '文件和照片', body: '附上截图或文档，直接提问。' },
      { title: '插件', body: '通过 MCP 服务器把其他服务连接到 Claude。' },
      { title: '三种模型', body: '每个对话可选 Opus、Sonnet 或 Haiku，工作变了就切换。' },
    ],
  },
  steps: {
    title: '从下载到第一次修复',
    items: [
      { title: '安装并注册', body: '下载应用并创建账号。管理员随后批准 Claude 权限，并为账号添加 Claude 密钥。' },
      { title: '选择文件夹', body: '选择电脑上的一个项目，或在云端新建一个。' },
      { title: '说出你的要求', body: '像跟同事说话一样写下来。Claude 会显示步骤，需要你时会询问。' },
    ],
  },
  team: {
    title: '适合由组织来管理', body: '在一个地方添加成员、分配余额，并查看费用。',
    items: [
      { title: '成员和部门', body: '创建账号、设置角色，决定谁可以使用 Claude。' },
      { title: '用量', body: '查看每个人和每个模型的 Token 数量与估算费用。' },
      { title: '审计日志', body: '记录登录、命令和批准，不包含对话内容。' },
    ],
    alt: 'C2U 的用量页面，显示余额、今日费用和每日图表',
  },
  pricing: {
    title: '方案按月，工作按余额', body: '选择一个 30 天的方案，再为 Claude 的工作充值余额。', period: '30 天', link: '查看方案和价格',
    plans: [
      { id: 'personal', name: '个人版', detail: '一个人，使用自己的工作区。' },
      { id: 'studio', name: '工作室版', detail: '在这台电脑上的日常工作，包含 Claude Opus 5.6。' },
      { id: 'office', name: '办公版', detail: '适合团队，包含管理、备份和审计日志。' },
    ],
    credit: { title: '余额用完就停止', body: '余额用完后，Claude 会停下来等待充值。' },
  },
  faq: {
    title: '大家最先问的问题',
    items: [
      { q: 'C2U 是什么？', a: 'C2U 是用 Claude 编写代码的应用。Claude 可以读取项目、修改文件、运行命令，需要批准的命令由你决定。它有桌面应用，也可以在浏览器中使用。' },
      { q: 'Claude 会不经询问就修改文件吗？', a: '在普通模式下，Claude 编辑项目文件时不会询问，运行大多数命令前会询问。如果只想让它阅读和提建议，请选择计划模式。每次编辑都会列在更改中，方便检查。' },
      { q: '我的代码会离开电脑吗？', a: '文件保留在你的电脑上。Claude 读取的部分会经过 C2U 服务器发送给模型，对话保存在你的历史记录中。请不要打开含有不可分享内容的文件夹。' },
      { q: 'Claude 会损坏我的电脑吗？', a: '格式化磁盘、修改注册表或要求管理员权限的命令始终被禁止。删除文件和推送代码需要你批准，但在自动模式下 Claude 不会询问。' },
      { q: '支持哪些电脑？', a: 'Windows、Mac 和 Linux。在手机或公用电脑上，可以用浏览器打开 C2U 并使用云端工作区。' },
      { q: '安装时为什么 Windows 或 Mac 会显示警告？', a: '安装程序尚未签名，所以系统第一次会提醒你。安装指南用图片说明了每一步。' },
      { q: '价格是多少？', a: '方案有效期为 30 天，Claude 的工作从你充值的余额中扣除。价格页面始终显示当前价格。' },
      { q: '电脑关机时定时任务会运行吗？', a: '不会。电脑处于唤醒状态且 C2U 已打开（包括在托盘中）时才会运行。如果错过了一次，下次打开 C2U 时会补运行一次。' },
    ],
  },
  final: { title: ['下一个问题，', '一句话就能开始修。'], body: '安装 C2U，选择文件夹，告诉 Claude 哪里不对。' },
  footer: {
    about: 'Claude 进入你的项目，由你做主。', product: '产品', help: '帮助', guide: '安装指南', signIn: '在浏览器中打开', plans: '方案和价格',
    download: '下载', privacy: '隐私政策', terms: '服务条款', trademark: 'C2U 是独立产品，并非由 Anthropic 开发。Claude 是 Anthropic 的商标。',
  },
  missing: { title: '页面不存在', body: '地址可能已过期或输入有误。', back: '返回首页' },
}

const zhTW: Content = {
  meta: {
    title: 'C2U：Claude 寫程式，你來核准指令',
    description: 'C2U 是一款桌面應用程式。Claude 在你自己的電腦上讀取專案、修改檔案、執行指令，執行前由你核准。支援 Windows、Mac 和 Linux。',
  },
  skip: '跳到正文',
  nav: { rules: '權限', schedule: '排程工作', pricing: '價格', faq: '常見問題', main: '主導覽', open: '開啟選單', close: '關閉選單', language: '語言' },
  cta: '下載 C2U',
  ctaMissing: '尚未設定下載網址',
  hero: {
    title: ['Claude 寫程式，', '你來核准指令。'],
    body: 'C2U 讓 Claude 直接進入你的專案。它在你自己的電腦上讀檔案、修問題、跑測試，遇到重要的指令會先停下來問你。',
    proof: '可使用 Claude Opus 5.6、Sonnet 5.6 和 Haiku 5.5。支援 Windows、Mac 和 Linux。',
    browser: '在瀏覽器中使用',
  },
  demo: {
    label: '試試核准步驟', hint: '這個示範可以操作。回答 Claude，看看會發生什麼。', sample: '這是使用範例專案的預錄示範，沒有執行模型。',
    session: '修正發票總額', place: '這台電腦',
    ask: '有折扣的訂單，發票上的總額不對。找出原因並修好。',
    read: '讀取了 3 個檔案',
    found: '折扣是在總額四捨五入之後才減去的，所以有些發票會差一分錢。我把它移到了四捨五入之前。',
    edited: '已編輯', changes: '變更',
    command: '允許 Claude 執行此指令嗎？', risky: '此操作可能刪除檔案、變更歷史紀錄或影響專案以外的內容。',
    deny: '拒絕', allow: '允許一次', running: '正在執行',
    passed: '42 個測試通過', ready: '修正有效，測試全部通過。要推送這個分支嗎？',
    denyTest: '好的，我沒有執行測試。修改在 src/invoice.ts 中，你可以自己檢查。',
    pushed: '已推送。可以為這個分支建立拉取請求了。', denyPush: '好的，沒有推送任何內容。修正保留在這台電腦上。',
    replay: '再試一次', input: '隨便問', mode: '詢問權限',
  },
  shift: {
    title: '不用再把程式碼搬進聊天視窗',
    before: '使用一般聊天', beforeItems: ['複製檔案', '解釋專案的其他部分', '把答案貼回去', '執行，複製錯誤，再來一遍'],
    after: '使用 C2U', afterItems: ['選擇專案資料夾', '說出你的要求', '核准指令', '檢查完成的修改'],
  },
  rules: {
    title: 'Claude 能做多少，由你決定',
    body: '每個對話都可以選擇模式，並隨時變更。在這裡切換，看看真實指令會怎樣處理。',
    legend: '權限模式',
    modes: [
      { name: '詢問權限', hint: '可自由編輯和查看檔案，執行其他指令前會詢問。' },
      { name: '計畫', hint: '只讀取和擬定計畫，不做任何變更。' },
      { name: '自動', hint: '從不詢問。被禁止的操作仍然禁止。' },
    ],
    read: '讀取和搜尋檔案', edit: '編輯專案中的檔案',
    states: { run: '直接執行', ask: '先問你', block: '禁止' },
    note: '以上是在你自己電腦上對話時的規則。在雲端，常見的測試指令也會直接執行。',
  },
  tagline: '把枯燥的那一半交給 Claude。決定、檢查和最後一句話，留給你自己。',
  schedule: {
    title: '坐下來的時候，結果已經準備好了',
    body: '工作只需儲存一次，Claude 就會每小時、每天、平日或每週執行。結果會像一般對話一樣等著你。',
    points: ['每個平日 09:00 總結前一天的變更', '每週一執行測試，並解釋哪些失敗了', '每週五起草發行說明'],
    alt: 'C2U 的排程工作頁面，顯示三個已儲存的工作和最近的結果',
  },
  places: {
    title: '你的電腦或雲端，都在一個應用程式裡',
    computer: { title: '在這台電腦上', body: 'Claude 在你選擇的資料夾裡工作，使用你已經安裝的工具。', points: ['你自己的檔案、終端機和 git', '排程工作', 'Windows、Mac 和 Linux'] },
    cloud: { title: '在雲端', body: 'Claude 在伺服器上工作，使用只屬於你的工作區。', points: ['任何瀏覽器都能開啟', '關閉分頁後繼續工作', '可連結 GitHub 儲存庫'] },
  },
  tools: {
    title: '整個專案，一個視窗',
    items: [
      { title: '編輯器', body: '在對話旁邊用分頁開啟檔案，自己動手修改。' },
      { title: '終端機', body: '在專案資料夾裡執行你自己的指令。' },
      { title: 'Git', body: '查看每一處變更，提交、推送並建立拉取請求。' },
      { title: '檔案和照片', body: '附上截圖或文件，直接提問。' },
      { title: '外掛', body: '透過 MCP 伺服器把其他服務連接到 Claude。' },
      { title: '三種模型', body: '每個對話可選 Opus、Sonnet 或 Haiku，工作變了就切換。' },
    ],
  },
  steps: {
    title: '從下載到第一次修正',
    items: [
      { title: '安裝並註冊', body: '下載應用程式並建立帳號。管理員隨後核准 Claude 權限，並為帳號加入 Claude 金鑰。' },
      { title: '選擇資料夾', body: '選擇電腦上的一個專案，或在雲端新建一個。' },
      { title: '說出你的要求', body: '像跟同事說話一樣寫下來。Claude 會顯示步驟，需要你時會詢問。' },
    ],
  },
  team: {
    title: '適合由組織來管理', body: '在一個地方新增成員、分配餘額，並查看費用。',
    items: [
      { title: '成員和部門', body: '建立帳號、設定角色，決定誰可以使用 Claude。' },
      { title: '用量', body: '查看每個人和每個模型的 Token 數量與估算費用。' },
      { title: '稽核紀錄', body: '記錄登入、指令和核准，不包含對話內容。' },
    ],
    alt: 'C2U 的用量頁面，顯示餘額、今日費用和每日圖表',
  },
  pricing: {
    title: '方案按月，工作按餘額', body: '選擇一個 30 天的方案，再為 Claude 的工作儲值餘額。', period: '30 天', link: '查看方案和價格',
    plans: [
      { id: 'personal', name: '個人版', detail: '一個人，使用自己的工作區。' },
      { id: 'studio', name: '工作室版', detail: '在這台電腦上的日常工作，包含 Claude Opus 5.6。' },
      { id: 'office', name: '辦公版', detail: '適合團隊，包含管理、備份和稽核紀錄。' },
    ],
    credit: { title: '餘額用完就停止', body: '餘額用完後，Claude 會停下來等待儲值。' },
  },
  faq: {
    title: '大家最先問的問題',
    items: [
      { q: 'C2U 是什麼？', a: 'C2U 是用 Claude 撰寫程式的應用程式。Claude 可以讀取專案、修改檔案、執行指令，需要核准的指令由你決定。它有桌面應用程式，也可以在瀏覽器中使用。' },
      { q: 'Claude 會不經詢問就修改檔案嗎？', a: '在一般模式下，Claude 編輯專案檔案時不會詢問，執行大多數指令前會詢問。如果只想讓它閱讀和提建議，請選擇計畫模式。每次編輯都會列在變更中，方便檢查。' },
      { q: '我的程式碼會離開電腦嗎？', a: '檔案保留在你的電腦上。Claude 讀取的部分會經過 C2U 伺服器傳送給模型，對話儲存在你的歷史紀錄中。請不要開啟含有不可分享內容的資料夾。' },
      { q: 'Claude 會損壞我的電腦嗎？', a: '格式化磁碟、修改登錄檔或要求系統管理員權限的指令一律禁止。刪除檔案和推送程式碼需要你核准，但在自動模式下 Claude 不會詢問。' },
      { q: '支援哪些電腦？', a: 'Windows、Mac 和 Linux。在手機或公用電腦上，可以用瀏覽器開啟 C2U 並使用雲端工作區。' },
      { q: '安裝時為什麼 Windows 或 Mac 會顯示警告？', a: '安裝程式尚未簽署，所以系統第一次會提醒你。安裝指南用圖片說明了每一步。' },
      { q: '價格是多少？', a: '方案有效期為 30 天，Claude 的工作從你儲值的餘額中扣除。價格頁面一律顯示目前價格。' },
      { q: '電腦關機時排程工作會執行嗎？', a: '不會。電腦處於喚醒狀態且 C2U 已開啟（包括在系統匣中）時才會執行。如果錯過了一次，下次開啟 C2U 時會補執行一次。' },
    ],
  },
  final: { title: ['下一個問題，', '一句話就能開始修。'], body: '安裝 C2U，選擇資料夾，告訴 Claude 哪裡不對。' },
  footer: {
    about: 'Claude 進入你的專案，由你做主。', product: '產品', help: '說明', guide: '安裝指南', signIn: '在瀏覽器中開啟', plans: '方案和價格',
    download: '下載', privacy: '隱私權政策', terms: '服務條款', trademark: 'C2U 是獨立產品，並非由 Anthropic 開發。Claude 是 Anthropic 的商標。',
  },
  missing: { title: '頁面不存在', body: '網址可能已過期或輸入有誤。', back: '返回首頁' },
}

export const CONTENT: Record<Lang, Content> = { en, 'zh-CN': zhCN, 'zh-TW': zhTW }
