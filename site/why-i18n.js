// Why the best move is better and why the game move was a mistake. Facts come from
// engine/explain.js (port of the prototype's kfa/explain.py); same wording as the prototype.
(function (T) {
  const RU = {
    nom: { p: "пешка", n: "конь", b: "слон", r: "ладья", q: "ферзь", k: "король" },
    acc: { p: "пешку", n: "коня", b: "слона", r: "ладью", q: "ферзя", k: "короля" },
  };
  const KY = {
    nom: { p: "пешка", n: "ат", b: "пил", r: "ладья", q: "ферзь", k: "падыша" },
    acc: { p: "пешканы", n: "атты", b: "пилди", r: "ладьяны", q: "ферзди", k: "падышаны" },
  };
  const EN = { nom: { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" } };
  const ruMoves = n => (n % 10 === 1 && n % 100 !== 11) ? "ход" : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? "хода" : "ходов";
  const mw = (n, w) => n >= 9 ? w[5] : n >= 7 ? w[4] : n >= 5 ? w[3] : n >= 3 ? w[2] : n === 2 ? w[1] : w[0];
  const ruW = ["пешка", "две пешки", "лёгкая фигура", "ладья", "ладья с лишним", "ферзь"];
  const kyW = ["бир пешка", "эки пешка", "жеңил фигура", "ладья", "ладьядан көп", "ферзь"];
  const enW = ["a pawn", "two pawns", "a minor piece", "a rook", "a rook and more", "a queen"];

  T.ru.why = {
    good: b => `Почему ${b} лучше`, bad: p => `Почему ${p} ошибка`,
    check: "Ход с шахом.",
    g: {
      mates: f => f.n === 1 ? "Это мат." : `Ведёт к мату в ${f.n} ${ruMoves(f.n)}.`,
      fork: f => `Вилка: ${RU.nom[f.pc]} с ${f.sq} нападает сразу на ${RU.acc[f.tgs[0][0]]} и ${RU.acc[f.tgs[1][0]]}.`,
      pin: f => `Связка: ${RU.acc[f.f]} соперника на ${f.fsq} нельзя увести, за этой фигурой стоит ${RU.nom[f.bk]}.`,
      skewer: f => `Сквозной удар: после ухода фигуры с ${f.fsq} вы забираете ${RU.acc[f.bk]} на ${f.bsq}.`,
      discovered: f => `Вскрытое нападение: открывается линия, и ${RU.nom[f.pc]} с ${f.sq} нападает на ${RU.acc[f.tg]} на ${f.tsq}.`,
      double_check: () => "Двойной шах: соперник может только уйти королём.",
      promotion: () => "Пешка проходит в ферзи.",
      wins: f => `Забирает ${RU.acc[f.pc]} на ${f.sq} и выигрывает материал.`,
      wins_mat: f => `В варианте вы выигрываете материал: примерно ${mw(f.n, ruW)}.`,
      saves: f => `Уводит ${RU.acc[f.pc]} с ${f.sq} из-под удара.`,
      prevents: f => `Не даёт сопернику сыграть ${f.by}.`,
      threat: f => `Создаёт угрозу забрать ${RU.acc[f.pc]} на ${f.sq}.`,
      threat_mate: f => `Создаёт угрозу мата: ${f.by}.`,
      keeps: f => f.wp >= 55 ? `Сохраняет перевес: шансы остаются около ${f.wp}%.` : `Держит позицию: шансы остаются около ${f.wp}%.`,
    },
    b: {
      mate_allowed: f => f.n === 1 ? `Соперник ставит мат ходом ${f.by}.` : `После этого соперник ставит мат в ${f.n} ${ruMoves(f.n)}, начиная с ${f.by}.`,
      mate_attack: f => f.by ? `Король остаётся открытым: после ${f.by} у соперника решающая атака.` : "Король остаётся открытым, и у соперника решающая атака.",
      moved_into: f => f.def ? `Ход ставит ${RU.acc[f.pc]} на ${f.sq} под удар более дешёвой фигуры: ${f.by}.` : `Ход ставит ${RU.acc[f.pc]} на ${f.sq}, где его никто не защищает, и соперник забирает фигуру ходом ${f.by}.`,
      still_loose: f => `${RU.nom[f.pc][0].toUpperCase() + RU.nom[f.pc].slice(1)} на ${f.sq} так и остаётся под ударом, и соперник забирает фигуру ходом ${f.by}.`,
      left_loose: f => f.def ? `После этого соперник выгодно забирает ${RU.acc[f.pc]} на ${f.sq}: ${f.by}.` : `После этого ${RU.acc[f.pc]} на ${f.sq} некому защитить, и соперник забирает фигуру: ${f.by}.`,
      opp_fork: f => `${f.late ? "Дальше в варианте соперник делает вилку" : "Соперник отвечает вилкой"} ${f.by}: ${RU.nom[f.pc]} нападает сразу на ${RU.acc[f.tgs[0][0]]} и ${RU.acc[f.tgs[1][0]]}.`,
      opp_pin: f => `Соперник ставит связку ходом ${f.by}: ${RU.acc[f.f]} на ${f.fsq} нельзя увести, за этой фигурой стоит ${RU.nom[f.bk]}.`,
      opp_skewer: f => `Соперник делает сквозной удар ${f.by}: после ухода фигуры с ${f.fsq} он забирает ${RU.acc[f.bk]} на ${f.bsq}.`,
      opp_discovered: f => `Соперник делает вскрытое нападение ${f.by}: открывается линия, и ${RU.nom[f.pc]} с ${f.sq} нападает на ${RU.acc[f.tg]} на ${f.tsq}.`,
      opp_double_check: f => `Соперник даёт двойной шах ${f.by}, от него можно только уйти королём.`,
      opp_promotion: f => `Соперник проводит пешку в ферзи: ${f.by}.`,
      loses_mat: f => `В итоге вы теряете материал: примерно ${mw(f.n, ruW)}.`,
      king_shield: () => "Ход пешкой ослабляет укрытие вашего короля.",
      opp_check: f => `Соперник отвечает шахом ${f.by} и перехватывает инициативу.`,
      missed_chance: () => "Ход в партии упускает этот шанс: соперник успевает защититься.",
      positional: f => f.by ? `Сразу материал не теряется, но после ${f.by} позиция соперника становится заметно лучше.` : "Сразу материал не теряется, но позиция заметно ухудшается.",
    },
  };
  T.ky.why = {
    good: b => `${b} эмне үчүн жакшы`, bad: p => `${p} эмне үчүн ката`,
    check: "Шах менен.",
    g: {
      mates: f => f.n === 1 ? "Бул мат." : `${f.n} жүрүштө матка алып барат.`,
      fork: f => `Айры: ${f.sq} талаасындагы ${KY.nom[f.pc]} бир эле учурда ${KY.acc[f.tgs[0][0]]} жана ${KY.acc[f.tgs[1][0]]} чабуулдайт.`,
      pin: f => `Байлоо: атаандаш ${f.fsq} талаасындагы ${KY.acc[f.f]} кетире албайт, анын артында ${KY.nom[f.bk]} турат.`,
      skewer: f => `Тешип өтүүчү сокку: ${f.fsq} талаасындагы фигура кеткенде, сиз ${f.bsq} талаасындагы ${KY.acc[f.bk]} аласыз.`,
      discovered: f => `Ачылган чабуул: сызык ачылып, ${f.sq} талаасындагы ${KY.nom[f.pc]} ${f.tsq} талаасындагы ${KY.acc[f.tg]} чабуулдайт.`,
      double_check: () => "Кош шах: атаандаш падыша менен гана кача алат.",
      promotion: () => "Пешка ферзге айланат.",
      wins: f => `${f.sq} талаасындагы ${KY.acc[f.pc]} алып, материал утат.`,
      wins_mat: f => `Вариантта материал утасыз: болжол менен ${mw(f.n, kyW)}.`,
      saves: f => `${f.sq} талаасындагы ${KY.acc[f.pc]} соккудан алып кетет.`,
      prevents: f => `Атаандашка ${f.by} ойногонго жол бербейт.`,
      threat: f => `${f.sq} талаасындагы ${KY.acc[f.pc]} алуу коркунучун түзөт.`,
      threat_mate: f => `Мат коркунучун түзөт: ${f.by}.`,
      keeps: f => f.wp >= 55 ? `Артыкчылыкты сактайт: мүмкүнчүлүк болжол менен ${f.wp}% бойдон калат.` : `Абалды кармайт: мүмкүнчүлүк болжол менен ${f.wp}% бойдон калат.`,
    },
    b: {
      mate_allowed: f => f.n === 1 ? `Атаандаш ${f.by} жүрүшү менен мат коёт.` : `Андан кийин атаандаш ${f.by} жүрүшүнөн баштап ${f.n} жүрүштө мат коёт.`,
      mate_attack: f => f.by ? `Падышаңыз ачык калат: ${f.by} жүрүшүнөн кийин атаандаштын чабуулу чечүүчү болот.` : "Падышаңыз ачык калат, атаандаштын чабуулу чечүүчү болот.",
      moved_into: f => f.def ? `Бул жүрүш ${KY.acc[f.pc]} ${f.sq} талаасына арзаныраак фигуранын соккусуна коёт: ${f.by}.` : `Бул жүрүш ${KY.acc[f.pc]} ${f.sq} талаасына коргоосуз коёт, атаандаш аны ${f.by} менен алат.`,
      still_loose: f => `${f.sq} талаасындагы ${KY.nom[f.pc]} соккудан чыкпай калат, атаандаш аны ${f.by} менен алат.`,
      left_loose: f => f.def ? `Андан кийин атаандаш ${f.sq} талаасындагы ${KY.acc[f.pc]} пайдалуу алат: ${f.by}.` : `Андан кийин ${f.sq} талаасындагы ${KY.acc[f.pc]} коргой турган эч ким жок, атаандаш аны алат: ${f.by}.`,
      opp_fork: f => `${f.late ? "Варианттын уландысында атаандаш" : "Атаандаш"} ${f.by} айрысын жасайт: ${KY.nom[f.pc]} бир эле учурда ${KY.acc[f.tgs[0][0]]} жана ${KY.acc[f.tgs[1][0]]} чабуулдайт.`,
      opp_pin: f => `Атаандаш ${f.by} менен байлайт: ${f.fsq} талаасындагы ${KY.acc[f.f]} кетире албайсыз, анын артында ${KY.nom[f.bk]} турат.`,
      opp_skewer: f => `Атаандаш ${f.by} менен тешип өтүүчү сокку урат: ${f.fsq} талаасындагы фигура кеткенде, ал ${f.bsq} талаасындагы ${KY.acc[f.bk]} алат.`,
      opp_discovered: f => `Атаандаш ${f.by} менен ачылган чабуул жасайт: сызык ачылып, ${f.sq} талаасындагы ${KY.nom[f.pc]} ${f.tsq} талаасындагы ${KY.acc[f.tg]} чабуулдайт.`,
      opp_double_check: f => `Атаандаш ${f.by} менен кош шах берет, андан падыша менен гана качууга болот.`,
      opp_promotion: f => `Атаандаш пешкасын ферзге айлантат: ${f.by}.`,
      loses_mat: f => `Натыйжада материал жоготосуз: болжол менен ${mw(f.n, kyW)}.`,
      king_shield: () => "Пешка менен жүрүү падышаңыздын коргонуусун алсыратат.",
      opp_check: f => `Атаандаш ${f.by} шахы менен жооп берип, демилгени колго алат.`,
      missed_chance: () => "Оюндагы жүрүш бул мүмкүнчүлүктү колдон чыгарат: атаандаш коргонуп үлгүрөт.",
      positional: f => f.by ? `Материал дароо жоголбойт, бирок ${f.by} жүрүшүнөн кийин атаандаштын абалы бир топ жакшырат.` : "Материал дароо жоголбойт, бирок абалыңыз бир топ начарлайт.",
    },
  };
  const n = EN.nom;
  T.en.why = {
    good: b => `Why ${b} is better`, bad: p => `Why ${p} is a mistake`,
    check: "It comes with check.",
    g: {
      mates: f => f.n === 1 ? "This is mate." : `It leads to mate in ${f.n}.`,
      fork: f => `Fork: the ${n[f.pc]} on ${f.sq} attacks the ${n[f.tgs[0][0]]} and the ${n[f.tgs[1][0]]} at once.`,
      pin: f => `Pin: the opponent's ${n[f.f]} on ${f.fsq} can't move away because the ${n[f.bk]} stands behind it.`,
      skewer: f => `Skewer: when the ${n[f.f]} on ${f.fsq} moves, you take the ${n[f.bk]} on ${f.bsq}.`,
      discovered: f => `Discovered attack: a line opens and the ${n[f.pc]} on ${f.sq} attacks the ${n[f.tg]} on ${f.tsq}.`,
      double_check: () => "Double check: the opponent can only move the king.",
      promotion: () => "The pawn promotes.",
      wins: f => `It takes the ${n[f.pc]} on ${f.sq} and wins material.`,
      wins_mat: f => `The line wins material, about ${mw(f.n, enW)}.`,
      saves: f => `It moves your ${n[f.pc]} on ${f.sq} out of attack.`,
      prevents: f => `It stops ${f.by}.`,
      threat: f => `It threatens to take the ${n[f.pc]} on ${f.sq}.`,
      threat_mate: f => `It threatens mate: ${f.by}.`,
      keeps: f => f.wp >= 55 ? `It keeps the advantage: your chances stay around ${f.wp}%.` : `It holds the position: your chances stay around ${f.wp}%.`,
    },
    b: {
      mate_allowed: f => f.n === 1 ? `The opponent mates with ${f.by}.` : `After this the opponent mates in ${f.n}, starting with ${f.by}.`,
      mate_attack: f => f.by ? `This leaves your king open: after ${f.by} the opponent's attack is decisive.` : "This leaves your king open, and the opponent's attack is decisive.",
      moved_into: f => f.def ? `This puts your ${n[f.pc]} on ${f.sq}, where a cheaper piece can take it: ${f.by}.` : `This puts your ${n[f.pc]} on ${f.sq}, where nothing defends it, and the opponent takes it with ${f.by}.`,
      still_loose: f => `Your ${n[f.pc]} on ${f.sq} stays under attack, and the opponent takes it with ${f.by}.`,
      left_loose: f => f.def ? `After this the opponent can win your ${n[f.pc]} on ${f.sq}: ${f.by}.` : `After this your ${n[f.pc]} on ${f.sq} has no defender, and the opponent takes it with ${f.by}.`,
      opp_fork: f => `${f.late ? "Later in the line the opponent forks" : "The opponent forks"} with ${f.by}: the ${n[f.pc]} attacks your ${n[f.tgs[0][0]]} and ${n[f.tgs[1][0]]} at once.`,
      opp_pin: f => `The opponent pins with ${f.by}: your ${n[f.f]} on ${f.fsq} can't move away because your ${n[f.bk]} stands behind it.`,
      opp_skewer: f => `The opponent skewers with ${f.by}: when your ${n[f.f]} on ${f.fsq} moves, your ${n[f.bk]} on ${f.bsq} falls.`,
      opp_discovered: f => `The opponent opens a line with ${f.by}: the ${n[f.pc]} on ${f.sq} now attacks your ${n[f.tg]} on ${f.tsq}.`,
      opp_double_check: f => `The opponent gives double check with ${f.by}; only a king move helps.`,
      opp_promotion: f => `The opponent promotes a pawn: ${f.by}.`,
      loses_mat: f => `In the end you lose material, about ${mw(f.n, enW)}.`,
      king_shield: () => "The pawn move weakens the shelter around your king.",
      opp_check: f => `The opponent answers with check, ${f.by}, and takes the initiative.`,
      missed_chance: () => "The game move lets this chance slip, and the opponent gets time to defend.",
      positional: f => f.by ? `No material is lost at once, but after ${f.by} the opponent's position becomes clearly better.` : "No material is lost at once, but your position gets clearly worse.",
    },
  };
  // Controls for playing the line on the board.
  T.ru.line = { best: "Лучший вариант", game: "Ход из партии", replay: "Повторить", back: "Ход назад", fwd: "Ход вперёд", start: "Исходная позиция" };
  T.ky.line = { best: "Эң жакшы вариант", game: "Оюндагы жүрүш", replay: "Кайталоо", back: "Бир жүрүш артка", fwd: "Бир жүрүш алга", start: "Баштапкы позиция" };
  T.en.line = { best: "Best line", game: "Game line", replay: "Replay", back: "Step back", fwd: "Step forward", start: "Start position" };
})(window.KFA_T);
