// Why the best move is better and why the game move was a mistake. Facts come from
// engine/explain.js (port of the prototype's kfa/explain.py). Every sentence names the
// pieces and squares involved, and every engine move is also given in words.
(function (T) {
  const RU = {
    nom: { p: "пешка", n: "конь", b: "слон", r: "ладья", q: "ферзь", k: "король" },
    acc: { p: "пешку", n: "коня", b: "слона", r: "ладью", q: "ферзя", k: "короля" },
    gen: { p: "пешки", n: "коня", b: "слона", r: "ладьи", q: "ферзя", k: "короля" },
    ins: { p: "пешкой", n: "конём", b: "слоном", r: "ладьёй", q: "ферзём", k: "королём" },
  };
  const KY = {
    nom: { p: "пешка", n: "ат", b: "пил", r: "ладья", q: "ферзь", k: "падыша" },
    acc: { p: "пешканы", n: "атты", b: "пилди", r: "ладьяны", q: "ферзди", k: "падышаны" },
    gen: { p: "пешканын", n: "аттын", b: "пилдин", r: "ладьянын", q: "ферздин", k: "падышанын" },
  };
  const EN = { nom: { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" } };
  const cap = s => s[0].toUpperCase() + s.slice(1);
  // "Be4+ (слон d5 → e4)": the move in notation and in words.
  const W = L => f => f.by ? (f.bm ? `${f.by} (${L.nom[f.bm.mp]} ${f.bm.mf} → ${f.bm.mt})` : f.by) : "";
  const ruMoves = n => (n % 10 === 1 && n % 100 !== 11) ? "ход" : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? "хода" : "ходов";
  const mw = (n, w) => n >= 9 ? w[5] : n >= 7 ? w[4] : n >= 5 ? w[3] : n >= 3 ? w[2] : n === 2 ? w[1] : w[0];
  const ruW = ["пешка", "две пешки", "лёгкая фигура", "ладья", "ладья с лишним", "ферзь"];
  const kyW = ["бир пешка", "эки пешка", "жеңил фигура", "ладья", "ладьядан көп", "ферзь"];
  const enW = ["a pawn", "two pawns", "a minor piece", "a rook", "a rook and more", "a queen"];

  const ru = W(RU), R = RU;
  T.ru.why = {
    goodHead: "почему этот ход сильнее", badHead: "почему ход в партии ошибка",
    good: b => `Почему ${b} лучше`, bad: p => `Почему ${p} ошибка`,
    check: "Ход с шахом.",
    g: {
      mates: f => f.n === 1 ? "Это мат." : `Ведёт к мату в ${f.n} ${ruMoves(f.n)}.`,
      fork: f => `Вилка: ${R.nom[f.pc]} на ${f.sq} нападает сразу на ${R.acc[f.tgs[0][0]]} на ${f.tgs[0][1]} и ${R.acc[f.tgs[1][0]]} на ${f.tgs[1][1]}.`,
      pin: f => `Связка: ${R.nom[f.pc]} на ${f.sq} держит ${R.acc[f.f]} соперника на ${f.fsq}. Эту фигуру нельзя увести, за ней стоит ${R.nom[f.bk]} на ${f.bsq}.`,
      skewer: f => `Сквозной удар: ${R.nom[f.pc]} на ${f.sq} нападает на ${R.acc[f.f]} на ${f.fsq}. Когда эта фигура уйдёт, вы забираете ${R.acc[f.bk]} на ${f.bsq}.`,
      discovered: f => `Вскрытое нападение: открывается линия, и ${R.nom[f.pc]} с ${f.sq} нападает на ${R.acc[f.tg]} на ${f.tsq}.`,
      double_check: () => "Двойной шах: соперник может только уйти королём.",
      promotion: () => "Пешка проходит в ферзи.",
      wins: f => f.att ? `${cap(R.nom[f.mp])} с ${f.mf} уходит из-под удара и сам забирает нападавшего: ${R.acc[f.pc]} на ${f.sq}. Это выигрывает материал.` : f.mp ? `${cap(R.nom[f.mp])} с ${f.mf} забирает ${R.acc[f.pc]} на ${f.sq} и выигрывает материал.` : `Забирает ${R.acc[f.pc]} на ${f.sq} и выигрывает материал.`,
      wins_mat: f => `В варианте вы выигрываете материал: примерно ${mw(f.n, ruW)}.`,
      saves: f => f.took ? `${cap(R.nom[f.pc])} с ${f.sq} уходит из-под удара, забирая нападавшего: ${R.acc[f.apc]} на ${f.asq}.` : f.apc ? `${cap(R.nom[f.pc])} уходит с ${f.sq} на ${f.to} из-под удара ${R.gen[f.apc]} с ${f.asq}.` : `${cap(R.nom[f.pc])} уходит с ${f.sq} на ${f.to} из-под удара.`,
      prevents: f => `Не даёт сопернику ответить ${ru(f)}.`,
      threat: f => f.mp ? `Создаёт угрозу: ${R.nom[f.mp]} с ${f.mf} может забрать ${R.acc[f.pc]} на ${f.sq}.` : `Создаёт угрозу забрать ${R.acc[f.pc]} на ${f.sq}.`,
      threat_mate: f => `Создаёт угрозу мата: ${ru(f)}.`,
      keeps: f => f.wp >= 55 ? `Сохраняет перевес: ваши шансы на победу остаются около ${f.wp}%.` : `Держит позицию: ваши шансы на победу остаются около ${f.wp}%.`,
    },
    b: {
      mate_allowed: f => f.n === 1 ? `Соперник ставит мат: ${ru(f)}.` : `После этого соперник ставит мат в ${f.n} ${ruMoves(f.n)}, начиная с ${ru(f)}.`,
      mate_attack: f => f.by ? `Ваш король остаётся открытым: после ${ru(f)} у соперника решающая атака.` : "Ваш король остаётся открытым, и у соперника решающая атака.",
      moved_into: f => f.def ? `Ход ставит ${R.acc[f.pc]} на ${f.sq} под удар ${R.gen[f.bm.mp]} с ${f.bm.mf}. Это фигура дешевле, и размен выгоден сопернику: ${f.by}.` : `Ход ставит ${R.acc[f.pc]} на ${f.sq} без защиты, и соперник забирает фигуру ${R.ins[f.bm.mp]} с ${f.bm.mf}: ${f.by}.`,
      still_loose: f => `${cap(R.nom[f.pc])} на ${f.sq} так и остаётся под ударом ${R.gen[f.bm.mp]} с ${f.bm.mf}, и соперник забирает фигуру: ${f.by}.`,
      left_loose: f => f.def ? `После этого соперник выгодно забирает ${R.acc[f.pc]} на ${f.sq} ${R.ins[f.bm.mp]} с ${f.bm.mf}: ${f.by}.` : `После этого ${R.acc[f.pc]} на ${f.sq} некому защитить, и соперник забирает фигуру ${R.ins[f.bm.mp]} с ${f.bm.mf}: ${f.by}.`,
      opp_fork: f => `${f.late ? "Дальше в варианте соперник делает вилку" : "Соперник отвечает вилкой"} ${ru(f)}: ${R.nom[f.pc]} на ${f.sq} нападает сразу на ${R.acc[f.tgs[0][0]]} на ${f.tgs[0][1]} и ${R.acc[f.tgs[1][0]]} на ${f.tgs[1][1]}.`,
      opp_pin: f => `Соперник ставит связку ходом ${ru(f)}: ${R.acc[f.f]} на ${f.fsq} нельзя увести, за этой фигурой стоит ${R.nom[f.bk]} на ${f.bsq}.`,
      opp_skewer: f => `Соперник делает сквозной удар ${ru(f)}: ${R.nom[f.pc]} нападает на ${R.acc[f.f]} на ${f.fsq}, а когда эта фигура уйдёт, забирает ${R.acc[f.bk]} на ${f.bsq}.`,
      opp_discovered: f => `Соперник делает вскрытое нападение ${ru(f)}: открывается линия, и ${R.nom[f.pc]} с ${f.sq} нападает на ${R.acc[f.tg]} на ${f.tsq}.`,
      opp_double_check: f => `Соперник даёт двойной шах ${ru(f)}, от него можно только уйти королём.`,
      opp_promotion: f => `Соперник проводит пешку в ферзи: ${ru(f)}.`,
      loses_mat: f => `В итоге вы теряете материал: примерно ${mw(f.n, ruW)}.`,
      king_shield: () => "Ход пешкой ослабляет укрытие вашего короля.",
      opp_check: f => `Соперник отвечает шахом ${ru(f)} и перехватывает инициативу.`,
      missed_chance: () => "Ход в партии упускает этот шанс: соперник успевает защититься.",
      positional: f => f.by ? `Сразу материал не теряется, но после ${ru(f)} позиция соперника становится заметно лучше.` : "Сразу материал не теряется, но позиция заметно ухудшается.",
    },
  };

  const ky = W(KY), K = KY;
  T.ky.why = {
    goodHead: "бул жүрүш эмне үчүн күчтүү", badHead: "оюндагы жүрүш эмне үчүн ката",
    good: b => `${b} эмне үчүн жакшы`, bad: p => `${p} эмне үчүн ката`,
    check: "Шах менен.",
    g: {
      mates: f => f.n === 1 ? "Бул мат." : `${f.n} жүрүштө матка алып барат.`,
      fork: f => `Айры: ${f.sq} талаасындагы ${K.nom[f.pc]} бир эле учурда ${f.tgs[0][1]} талаасындагы ${K.acc[f.tgs[0][0]]} жана ${f.tgs[1][1]} талаасындагы ${K.acc[f.tgs[1][0]]} чабуулдайт.`,
      pin: f => `Байлоо: ${f.sq} талаасындагы ${K.nom[f.pc]} атаандаштын ${f.fsq} талаасындагы ${K.acc[f.f]} кармап турат. Аны кетирүүгө болбойт, артында ${f.bsq} талаасындагы ${K.nom[f.bk]} турат.`,
      skewer: f => `Тешип өтүүчү сокку: ${f.sq} талаасындагы ${K.nom[f.pc]} ${f.fsq} талаасындагы ${K.acc[f.f]} чабуулдайт. Ал фигура кеткенде, сиз ${f.bsq} талаасындагы ${K.acc[f.bk]} аласыз.`,
      discovered: f => `Ачылган чабуул: сызык ачылып, ${f.sq} талаасындагы ${K.nom[f.pc]} ${f.tsq} талаасындагы ${K.acc[f.tg]} чабуулдайт.`,
      double_check: () => "Кош шах: атаандаш падыша менен гана кача алат.",
      promotion: () => "Пешка ферзге айланат.",
      wins: f => f.att ? `${f.mf} талаасындагы ${K.nom[f.mp]} соккудан чыгып, өзүнө кол салган ${f.sq} талаасындагы ${K.acc[f.pc]} алат. Бул материал утат.` : f.mp ? `${f.mf} талаасындагы ${K.nom[f.mp]} ${f.sq} талаасындагы ${K.acc[f.pc]} алып, материал утат.` : `${f.sq} талаасындагы ${K.acc[f.pc]} алып, материал утат.`,
      wins_mat: f => `Вариантта материал утасыз: болжол менен ${mw(f.n, kyW)}.`,
      saves: f => f.took ? `${f.sq} талаасындагы ${K.nom[f.pc]} өзүнө кол салган ${f.asq} талаасындагы ${K.acc[f.apc]} алып, соккудан чыгат.` : f.apc ? `${cap(K.nom[f.pc])} ${f.sq} талаасынан ${f.to} талаасына өтүп, ${f.asq} талаасындагы ${K.gen[f.apc]} соккусунан чыгат.` : `${cap(K.nom[f.pc])} ${f.sq} талаасынан ${f.to} талаасына өтүп, соккудан чыгат.`,
      prevents: f => `Атаандашка ${ky(f)} деп жооп берүүгө жол бербейт.`,
      threat: f => f.mp ? `Коркунуч түзөт: ${f.mf} талаасындагы ${K.nom[f.mp]} ${f.sq} талаасындагы ${K.acc[f.pc]} ала алат.` : `${f.sq} талаасындагы ${K.acc[f.pc]} алуу коркунучун түзөт.`,
      threat_mate: f => `Мат коркунучун түзөт: ${ky(f)}.`,
      keeps: f => f.wp >= 55 ? `Артыкчылыкты сактайт: жеңишке мүмкүнчүлүгүңүз болжол менен ${f.wp}% бойдон калат.` : `Абалды кармайт: жеңишке мүмкүнчүлүгүңүз болжол менен ${f.wp}% бойдон калат.`,
    },
    b: {
      mate_allowed: f => f.n === 1 ? `Атаандаш мат коёт: ${ky(f)}.` : `Андан кийин атаандаш ${ky(f)} жүрүшүнөн баштап ${f.n} жүрүштө мат коёт.`,
      mate_attack: f => f.by ? `Падышаңыз ачык калат: ${ky(f)} жүрүшүнөн кийин атаандаштын чабуулу чечүүчү болот.` : "Падышаңыз ачык калат, атаандаштын чабуулу чечүүчү болот.",
      moved_into: f => f.def ? `Бул жүрүш ${K.acc[f.pc]} ${f.sq} талаасына, атаандаштын ${f.bm.mf} талаасындагы ${K.gen[f.bm.mp]} соккусуна коёт. Ал арзаныраак фигура, алмашуу атаандашка пайдалуу: ${f.by}.` : `Бул жүрүш ${K.acc[f.pc]} ${f.sq} талаасына коргоосуз коёт, атаандаштын ${f.bm.mf} талаасындагы ${K.nom[f.bm.mp]} аны алат: ${f.by}.`,
      still_loose: f => `${f.sq} талаасындагы ${K.nom[f.pc]} ${f.bm.mf} талаасындагы ${K.gen[f.bm.mp]} соккусунан чыкпай калат, атаандаш аны алат: ${f.by}.`,
      left_loose: f => f.def ? `Андан кийин атаандаштын ${f.bm.mf} талаасындагы ${K.nom[f.bm.mp]} ${f.sq} талаасындагы ${K.acc[f.pc]} пайдалуу алат: ${f.by}.` : `Андан кийин ${f.sq} талаасындагы ${K.acc[f.pc]} коргой турган эч ким жок, атаандаштын ${f.bm.mf} талаасындагы ${K.nom[f.bm.mp]} аны алат: ${f.by}.`,
      opp_fork: f => `${f.late ? "Варианттын уландысында атаандаш" : "Атаандаш"} ${ky(f)} менен айры жасайт: ${f.sq} талаасындагы ${K.nom[f.pc]} бир эле учурда ${f.tgs[0][1]} талаасындагы ${K.acc[f.tgs[0][0]]} жана ${f.tgs[1][1]} талаасындагы ${K.acc[f.tgs[1][0]]} чабуулдайт.`,
      opp_pin: f => `Атаандаш ${ky(f)} менен байлайт: ${f.fsq} талаасындагы ${K.acc[f.f]} кетире албайсыз, анын артында ${f.bsq} талаасындагы ${K.nom[f.bk]} турат.`,
      opp_skewer: f => `Атаандаш ${ky(f)} менен тешип өтүүчү сокку урат: ${f.fsq} талаасындагы фигура кеткенде, ал ${f.bsq} талаасындагы ${K.acc[f.bk]} алат.`,
      opp_discovered: f => `Атаандаш ${ky(f)} менен ачылган чабуул жасайт: сызык ачылып, ${f.sq} талаасындагы ${K.nom[f.pc]} ${f.tsq} талаасындагы ${K.acc[f.tg]} чабуулдайт.`,
      opp_double_check: f => `Атаандаш ${ky(f)} менен кош шах берет, андан падыша менен гана качууга болот.`,
      opp_promotion: f => `Атаандаш пешкасын ферзге айлантат: ${ky(f)}.`,
      loses_mat: f => `Натыйжада материал жоготосуз: болжол менен ${mw(f.n, kyW)}.`,
      king_shield: () => "Пешка менен жүрүү падышаңыздын коргонуусун алсыратат.",
      opp_check: f => `Атаандаш ${ky(f)} шахы менен жооп берип, демилгени колго алат.`,
      missed_chance: () => "Оюндагы жүрүш бул мүмкүнчүлүктү колдон чыгарат: атаандаш коргонуп үлгүрөт.",
      positional: f => f.by ? `Материал дароо жоголбойт, бирок ${ky(f)} жүрүшүнөн кийин атаандаштын абалы бир топ жакшырат.` : "Материал дароо жоголбойт, бирок абалыңыз бир топ начарлайт.",
    },
  };

  const en = W(EN), n = EN.nom;
  T.en.why = {
    goodHead: "why this move is stronger", badHead: "why the game move is a mistake",
    good: b => `Why ${b} is better`, bad: p => `Why ${p} is a mistake`,
    check: "It comes with check.",
    g: {
      mates: f => f.n === 1 ? "This is mate." : `It leads to mate in ${f.n}.`,
      fork: f => `Fork: the ${n[f.pc]} on ${f.sq} attacks the ${n[f.tgs[0][0]]} on ${f.tgs[0][1]} and the ${n[f.tgs[1][0]]} on ${f.tgs[1][1]} at once.`,
      pin: f => `Pin: your ${n[f.pc]} on ${f.sq} pins the opponent's ${n[f.f]} on ${f.fsq}. It can't move away because the ${n[f.bk]} on ${f.bsq} stands behind it.`,
      skewer: f => `Skewer: your ${n[f.pc]} on ${f.sq} attacks the ${n[f.f]} on ${f.fsq}. When it moves, you take the ${n[f.bk]} on ${f.bsq}.`,
      discovered: f => `Discovered attack: a line opens and the ${n[f.pc]} on ${f.sq} attacks the ${n[f.tg]} on ${f.tsq}.`,
      double_check: () => "Double check: the opponent can only move the king.",
      promotion: () => "The pawn promotes.",
      wins: f => f.att ? `Your ${n[f.mp]} on ${f.mf} escapes the attack by taking the attacker, the ${n[f.pc]} on ${f.sq}. This wins material.` : f.mp ? `Your ${n[f.mp]} on ${f.mf} takes the ${n[f.pc]} on ${f.sq} and wins material.` : `It takes the ${n[f.pc]} on ${f.sq} and wins material.`,
      wins_mat: f => `The line wins material, about ${mw(f.n, enW)}.`,
      saves: f => f.took ? `Your ${n[f.pc]} on ${f.sq} escapes the attack by taking the attacker, the ${n[f.apc]} on ${f.asq}.` : f.apc ? `Your ${n[f.pc]} leaves ${f.sq} for ${f.to}, out of attack by the ${n[f.apc]} on ${f.asq}.` : `Your ${n[f.pc]} leaves ${f.sq} for ${f.to}, out of attack.`,
      prevents: f => `It stops the opponent's answer ${en(f)}.`,
      threat: f => f.mp ? `It creates a threat: your ${n[f.mp]} on ${f.mf} can take the ${n[f.pc]} on ${f.sq}.` : `It threatens to take the ${n[f.pc]} on ${f.sq}.`,
      threat_mate: f => `It threatens mate: ${en(f)}.`,
      keeps: f => f.wp >= 55 ? `It keeps your edge: your chance to win stays around ${f.wp}%.` : `It holds the position: your chance to win stays around ${f.wp}%.`,
    },
    b: {
      mate_allowed: f => f.n === 1 ? `The opponent mates: ${en(f)}.` : `After this the opponent mates in ${f.n}, starting with ${en(f)}.`,
      mate_attack: f => f.by ? `This leaves your king open: after ${en(f)} the opponent's attack is decisive.` : "This leaves your king open, and the opponent's attack is decisive.",
      moved_into: f => f.def ? `This puts your ${n[f.pc]} on ${f.sq}, where the opponent's ${n[f.bm.mp]} on ${f.bm.mf}, a cheaper piece, can take it: ${f.by}.` : `This puts your ${n[f.pc]} on ${f.sq} with no defender, and the opponent's ${n[f.bm.mp]} on ${f.bm.mf} takes it: ${f.by}.`,
      still_loose: f => `Your ${n[f.pc]} on ${f.sq} stays under attack by the ${n[f.bm.mp]} on ${f.bm.mf}, and the opponent takes it: ${f.by}.`,
      left_loose: f => f.def ? `After this the opponent's ${n[f.bm.mp]} on ${f.bm.mf} wins your ${n[f.pc]} on ${f.sq}: ${f.by}.` : `After this your ${n[f.pc]} on ${f.sq} has no defender, and the opponent's ${n[f.bm.mp]} on ${f.bm.mf} takes it: ${f.by}.`,
      opp_fork: f => `${f.late ? "Later in the line the opponent forks" : "The opponent forks"} with ${en(f)}: the ${n[f.pc]} on ${f.sq} attacks your ${n[f.tgs[0][0]]} on ${f.tgs[0][1]} and ${n[f.tgs[1][0]]} on ${f.tgs[1][1]} at once.`,
      opp_pin: f => `The opponent pins with ${en(f)}: your ${n[f.f]} on ${f.fsq} can't move away because your ${n[f.bk]} on ${f.bsq} stands behind it.`,
      opp_skewer: f => `The opponent skewers with ${en(f)}: the ${n[f.pc]} attacks your ${n[f.f]} on ${f.fsq}, and when it moves your ${n[f.bk]} on ${f.bsq} falls.`,
      opp_discovered: f => `The opponent opens a line with ${en(f)}: the ${n[f.pc]} on ${f.sq} now attacks your ${n[f.tg]} on ${f.tsq}.`,
      opp_double_check: f => `The opponent gives double check with ${en(f)}; only a king move helps.`,
      opp_promotion: f => `The opponent promotes a pawn: ${en(f)}.`,
      loses_mat: f => `In the end you lose material, about ${mw(f.n, enW)}.`,
      king_shield: () => "The pawn move weakens the shelter around your king.",
      opp_check: f => `The opponent answers with check, ${en(f)}, and takes the initiative.`,
      missed_chance: () => "The game move lets this chance slip, and the opponent gets time to defend.",
      positional: f => f.by ? `No material is lost at once, but after ${en(f)} the opponent's position becomes clearly better.` : "No material is lost at once, but your position gets clearly worse.",
    },
  };

  // Controls for playing the line on the board.
  T.ru.line = { best: "Лучший вариант", game: "Ход из партии", replay: "Повторить", back: "Ход назад", fwd: "Ход вперёд", start: "Исходная позиция" };
  T.ky.line = { best: "Эң жакшы вариант", game: "Оюндагы жүрүш", replay: "Кайталоо", back: "Бир жүрүш артка", fwd: "Бир жүрүш алга", start: "Баштапкы позиция" };
  T.en.line = { best: "Best line", game: "Game line", replay: "Replay", back: "Step back", fwd: "Step forward", start: "Start position" };

  // Rating buttons on the puzzle board: the move players at that rating play most often (Maia 3).
  const pc = x => x < 0.01 ? "<1" : String(Math.round(100 * x));
  T.ru.lvl = {
    head: "Как сыграли бы игроки другого рейтинга",
    note: "Рейтинг по шкале Lichess. Модель Maia показывает самый частый ход людей этого уровня.",
    loading: p => `Загружаю модель Maia (около 33 МБ, один раз): ${p}%`,
    thinking: "Stockfish оценивает этот ход…",
    error: "Не удалось загрузить модель. Проверьте интернет и нажмите ещё раз.",
    top: (elo, p) => `самый частый ход у игроков около ${elo}: ${pc(p)}%`,
    isBest: "Это лучший ход по Stockfish.",
    isGame: "Это ваш ход из партии: на этом уровне его делают чаще всего.",
    ok: wp => `Тоже хороший ход: ваши шансы на победу почти не меняются, ${wp}% по оценке Stockfish.`,
    worse: (a, b) => `Слабее хода Stockfish: ваши шансы на победу ${a}% после лучшего хода и ${b}% после этого.`,
    shares: (b, pb, g, pg) => g ? `На этом уровне лучший ход ${b} находят ${pc(pb)}% игроков, ваш ход ${g} делают ${pc(pg)}%.` : `На этом уровне лучший ход ${b} находят ${pc(pb)}% игроков.`,
    legend: "Синяя стрелка: ход игроков этого уровня. Зелёная: лучший ход.",
    whyHead: "почему этот ход слабее",
  };
  T.ky.lvl = {
    head: "Башка рейтингдеги оюнчулар кандай жүрмөк",
    note: "Рейтинг Lichess шкаласы боюнча. Maia модели ушул деңгээлдеги адамдардын эң көп жасаган жүрүшүн көрсөтөт.",
    loading: p => `Maia модели жүктөлүүдө (болжол менен 33 МБ, бир жолу): ${p}%`,
    thinking: "Stockfish бул жүрүштү баалап жатат…",
    error: "Моделди жүктөй алган жокмун. Интернетти текшерип, кайра басыңыз.",
    top: (elo, p) => `${elo} чамасындагы оюнчулардын эң көп жүрүшү: ${pc(p)}%`,
    isBest: "Бул Stockfish боюнча эң жакшы жүрүш.",
    isGame: "Бул сиздин оюндагы жүрүшүңүз: бул деңгээлде эң көп ушундай жүрүшөт.",
    ok: wp => `Бул да жакшы жүрүш: жеңишке мүмкүнчүлүгүңүз дээрлик өзгөрбөйт, Stockfish баалоосу боюнча ${wp}%.`,
    worse: (a, b) => `Stockfish жүрүшүнөн алсызыраак: жеңишке мүмкүнчүлүгүңүз эң жакшы жүрүштөн кийин ${a}%, бул жүрүштөн кийин ${b}%.`,
    shares: (b, pb, g, pg) => g ? `Бул деңгээлде эң жакшы ${b} жүрүшүн оюнчулардын ${pc(pb)}% табат, сиздин ${g} жүрүшүңүздү ${pc(pg)}% жасайт.` : `Бул деңгээлде эң жакшы ${b} жүрүшүн оюнчулардын ${pc(pb)}% табат.`,
    legend: "Көк жебе: ушул деңгээлдеги оюнчулардын жүрүшү. Жашыл: эң жакшы жүрүш.",
    whyHead: "бул жүрүш эмне үчүн алсызыраак",
  };
  T.en.lvl = {
    head: "How players at other ratings would play",
    note: "Ratings on the Lichess scale. The Maia model shows the move people at that level play most often.",
    loading: p => `Loading the Maia model (about 33 MB, once): ${p}%`,
    thinking: "Stockfish is checking this move…",
    error: "Could not load the model. Check the connection and press again.",
    top: (elo, p) => `most common move for players around ${elo}: ${pc(p)}%`,
    isBest: "This is Stockfish's best move.",
    isGame: "This is your move from the game: at this level it is the most common choice.",
    ok: wp => `Also a good move: your chance to win stays about the same, ${wp}% by Stockfish's estimate.`,
    worse: (a, b) => `Weaker than Stockfish's move: your chance to win is ${a}% after the best move and ${b}% after this one.`,
    shares: (b, pb, g, pg) => g ? `At this level ${pc(pb)}% of players find the best move ${b}, and ${pc(pg)}% play your move ${g}.` : `At this level ${pc(pb)}% of players find the best move ${b}.`,
    legend: "Blue arrow: the move players at this level make. Green: the best move.",
    whyHead: "why this move is weaker",
  };
})(window.KFA_T);
