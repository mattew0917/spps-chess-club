export const openings = [
  {
    id: 'italian',
    name: 'Italian Game',
    eco: 'C50',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3',
    idea: 'The bishop on c4 looks straight at f7, the one pawn that only Black’s king guards at the start. It can keep that pressure while White builds a center.',
    white:
      'Use c3 to support d4. If you play d3 first, castle and bring the b1 knight around through d2 and f1.',
    black:
      'Develop with …Nf6 and castle. When White spends time moving a knight, check if …d5 can open the center.',
    history:
      'Pedro Damiano discussed this opening in 1512. Gioachino Greco later recorded attacking games that showed what a bishop on c4 could do.',
    source: 'https://www.chess.com/openings/Italian-Game',
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    eco: 'C60',
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1',
    idea: 'The bishop goes one square farther than in the Italian. From b5 it attacks the knight that defends e5. The question is when to trade it.',
    white:
      'After …a6, retreat to a4 to maintain the pressure. Protect e4 with Re1 before trying to win e5.',
    black:
      'Remember the trick after an early Bxc6 and Nxe5. A queen on d4 can attack the knight and the e4 pawn together if the d-file is open.',
    history:
      'Spanish priest Ruy López de Segura analyzed 3.Bb5 in a book published in 1561. His name and the alternative name Spanish Game both stuck.',
    source: 'https://www.chess.com/openings/Ruy-Lopez-Opening',
  },
  {
    id: 'scotch',
    name: 'Scotch Game',
    eco: 'C45',
    moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3',
    idea: 'White challenges e5 immediately. Trading the d-pawn clears a path for the bishop on c1 and brings a knight to the center.',
    white:
      'Watch how many pieces aim at d4. Against …Bc5, Be3 develops a piece while keeping the knight safe.',
    black:
      'Bring out a piece with a threat. Both …Bc5 and …Nf6 make White decide how to defend the center.',
    history:
      'London and Edinburgh played a match by correspondence starting in 1824. Edinburgh’s success with the central pawn push gave the Scotch its name.',
    source: 'https://www.chess.com/openings/Scotch-Game',
  },
  {
    id: 'kings-gambit',
    name: 'King’s Gambit',
    eco: 'C30',
    moves: 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5',
    idea: 'White offers a pawn to pull Black’s e-pawn away from the center. Moving the f-pawn also opens a diagonal toward White’s own king.',
    white: 'Develop Nf3 to cover h4. Look for a chance to put a pawn on d4 and a bishop on c4.',
    black:
      'Decide whether keeping the extra pawn is worth the time. Giving it back with a timely …d5 can free your pieces.',
    history:
      'A recorded game from 1560 between Ruy López and Leonardo da Cutri already featured this gambit. It later became a favorite of attacking players in the 1800s.',
    source: 'https://www.chess.com/openings/Kings-Gambit',
  },
  {
    id: 'vienna',
    name: 'Vienna Game',
    eco: 'C25',
    moves: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4',
    idea: 'Starting with Nc3 defends e4 and leaves the f-pawn free to move. That extra option can change a quiet game into a gambit.',
    white:
      'Choose between steady development with Bc4 and a direct f4. Before pushing, calculate Black’s reply in the center.',
    black:
      'Against the gambit, try 3…d5. Attacking e4 makes it harder for White to build an attack for free.',
    history:
      'Players based in Vienna helped bring 2.Nc3 into tournament play. Rudolf Spielmann and Savielly Tartakower were among its early champions.',
    source: 'https://www.chess.com/openings/Vienna-Game',
  },
  {
    id: 'four-knights',
    name: 'Four Knights Game',
    eco: 'C47',
    moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O',
    idea: 'Both players develop their knights before either bishop. The position looks equal, but the first pawn exchange can break the symmetry.',
    white:
      'Compare Bb5, which pins a defender after the d-pawn moves, with d4, which clears the center immediately.',
    black:
      'If you copy White’s moves, check the tactics on e4 and e5 each time. Castling gets the king out of the way of central checks.',
    history:
      'Freeborough and Ranken included this opening in their manual Chess Openings Ancient and Modern. In the older notation they used, Nc3 was written as a move to the queen’s bishop’s third square.',
    source: 'https://www.chess.com/openings/Four-Knights-Game',
  },
  {
    id: 'sicilian',
    name: 'Sicilian Defense',
    eco: 'B20',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3',
    idea: 'The c-pawn challenges d4 from the side. In the Open Sicilian, trading it for White’s d-pawn gives Black two central pawns against one and a half-open c-file.',
    white:
      'Use the lead in development. Defend e4 with Nc3, then decide where your king will be safest before advancing pawns.',
    black:
      'Use the c-file for a rook and look for …d5. If White castles long, the c-file points toward that king.',
    history:
      'Giulio Polerio recorded 1…c5 in 1594. The 1834 games between La Bourdonnais and McDonnell helped bring the defense to a wider audience.',
    source: 'https://www.chess.com/openings/Sicilian-Defense',
  },
  {
    id: 'french',
    name: 'French Defense',
    eco: 'C00',
    moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3',
    idea: 'Black builds a pawn wall with e6 and d5. When White advances e5, the locked pawns point each side toward a different wing.',
    white: 'Protect the base of the chain on d4. After c3, Nf3 adds a defender and helps White castle.',
    black:
      'Strike at d4 with …c5, …Nc6 and often …Qb6. Find a route for the light-squared bishop trapped behind e6.',
    history:
      'The name comes from a correspondence game started in 1834. The Paris team chose 1…e6 against London.',
    source: 'https://www.chess.com/openings/French-Defense',
  },
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defense',
    eco: 'B10',
    moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6',
    idea: 'The c6 pawn supports …d5 but leaves the c8 bishop’s diagonal open. Compare the moment that bishop moves with the same piece in the French.',
    white: 'Use the extra space from e5. Develop quickly and be ready to meet …c5 with support for d4.',
    black: 'Develop the bishop to f5 before …e6 shuts the door. Then challenge White’s center with …c5.',
    history:
      'Horatio Caro and Marcus Kann studied this defense in the 19th century. The opening preserves both players’ names.',
    source: 'https://www.chess.com/openings/Caro-Kann-Defense',
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian Defense',
    eco: 'B01',
    moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6',
    idea: 'Black challenges White’s first pawn at once. Recapturing with the queen gives White a chance to develop a knight with an attack.',
    white:
      'Play Nc3, then take space with d4. Develop the rest of your pieces instead of chasing the queen across the board.',
    black:
      'Choose a safe square for the queen. On a5 it can pin the c3 knight along the diagonal toward e1.',
    history:
      'Adolf Anderssen tried this defense twice against Paul Morphy in 1858. Later players such as Jacques Mieses made it a regular part of their play.',
    source: 'https://www.chess.com/openings/Scandinavian-Defense',
  },
  {
    id: 'pirc',
    name: 'Pirc Defense',
    eco: 'B07',
    moves: 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O',
    idea: 'Black invites White to build a big center. The bishop on g7 puts pressure on d4 once the knight on f6 moves.',
    white:
      'Finish development while the pawn center is still strong. Consider e5 when it will gain time against a knight.',
    black: 'Choose between …e5 and …c5. Watch which central pawn White has left less protected.',
    history:
      'Slovenian grandmaster Vasja Pirc helped bring this approach into wider use in the 1950s, long after players first tried its moves.',
    source: 'https://www.chess.com/openings/Pirc-Defense',
  },
  {
    id: 'alekhine',
    name: 'Alekhine’s Defense',
    eco: 'B02',
    moves: 'e4 Nf6 e5 Nd5 d4 d6 Nf3',
    idea: 'Black’s knight invites the e-pawn forward. Every pawn move gains space for White but leaves another square behind.',
    white:
      'Develop Nf3 to hold e5. Before chasing the knight again, count the moves needed to get your own pieces out.',
    black:
      'Undermine e5 with …d6. A trade there can turn White’s proud center into a collection of targets.',
    history:
      'Alexander Alekhine played 1…Nf6 in Budapest in 1921. His willingness to let opponents chase a knight with pawns made the defense memorable.',
    source: 'https://www.chess.com/openings/Alekhines-Defense',
  },
  {
    id: 'queens-gambit',
    name: 'Queen’s Gambit',
    eco: 'D06',
    moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7',
    idea: 'White offers the c-pawn to draw the d5 pawn away from the center. Black can accept it, support it with …e6 or defend it with …c6.',
    white:
      'If Black takes on c4, look for e3 and Bxc4. Against …e6, keep the pressure on d5 and develop the c1 bishop early.',
    black:
      'If you decline with …e6, plan a way to free the bishop on c8. A well-timed …c5 challenges d4 and opens lines.',
    history:
      'The Göttingen manuscript, an early collection of chess problems and openings from around 1500, already contains the Queen’s Gambit.',
    source: 'https://www.chess.com/openings/Queens-Gambit',
  },
  {
    id: 'london',
    name: 'London System',
    eco: 'D00',
    moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nf3',
    idea: 'The bishop reaches f4 before e3 closes its diagonal. White can then support d4 with a triangle of pawns on c3, d4 and e3.',
    white:
      'Develop the other bishop to d3 and look for Ne5. Check b2 whenever Black’s queen moves to b6.',
    black: 'Challenge d4 with …c5. After the c1 bishop leaves, …Qb6 can hit b2 and d4 at the same time.',
    history:
      'The bishop setup was known long before 1922. The London tournament that year helped give it its modern name and reputation.',
    source: 'https://www.chess.com/openings/London-System',
  },
  {
    id: 'slav',
    name: 'Slav Defense',
    eco: 'D10',
    moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5',
    idea: 'Black supports d5 with the c-pawn. The bishop on c8 stays free, but the knight on b8 will need a different route.',
    white: 'After …dxc4, a4 discourages …b5. Prepare e3 and recover the pawn with the bishop.',
    black:
      'Check the pressure on b7 before moving the c8 bishop. Capturing on c4 first can give the bishop time to get out.',
    history:
      'The Slav gained a following when Max Euwe and Alexander Alekhine repeatedly tested it in their two world championship matches.',
    source: 'https://www.chess.com/openings/Slav-Defense',
  },
  {
    id: 'kings-indian',
    name: 'King’s Indian Defense',
    eco: 'E70',
    moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5',
    idea: 'Black allows a broad white center and prepares to challenge it after castling. A locked center can lead to attacks on opposite wings.',
    white:
      'After d5, use the space on the queenside. A timely c5 can open a file before Black’s attack arrives.',
    black:
      'If the center closes, move the f6 knight to make way for …f5. Check that a central break cannot expose your king.',
    history:
      'David Bronstein helped persuade tournament players that giving White the center could work. Mikhail Tal and Garry Kasparov later made the defense a favorite.',
    source: 'https://www.chess.com/openings/Kings-Indian-Defense',
  },
  {
    id: 'nimzo-indian',
    name: 'Nimzo-Indian Defense',
    eco: 'E20',
    moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5',
    idea: 'Pinning the c3 knight stops it from supporting e4. Black may even give up a bishop to change White’s pawn structure.',
    white:
      'Decide how to meet …Bxc3. Taking with a pawn gives you the bishop pair, while Qc2 prepares to recapture with the queen.',
    black:
      'If you trade on c3, target the doubled pawns before White’s bishops find long, open diagonals.',
    history:
      'Aron Nimzowitsch championed this defense. A piece on b4 controlling a central square indirectly is a classic example of his approach.',
    source: 'https://www.chess.com/openings/Nimzo-Indian-Defense',
  },
  {
    id: 'dutch',
    name: 'Dutch Defense',
    eco: 'A80',
    moves: 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O',
    idea: 'The f-pawn controls e4 from the first move. Black gets space on the kingside at the cost of opening a diagonal near the king.',
    white:
      'Develop the bishop to g2 and attack the center with c4. Check whether e4 can open lines against Black’s king.',
    black:
      'Finish development before starting a pawn attack. Look for a knight outpost on e4 and a way to activate the c8 bishop.',
    history:
      'Paul Morphy used the Dutch in the 19th century. World champion Mikhail Botvinnik later made it a serious choice in top-level play.',
    source: 'https://www.chess.com/openings/Dutch-Defense',
  },
  {
    id: 'grunfeld',
    name: 'Grünfeld Defense',
    eco: 'D80',
    moves: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7',
    idea: 'Black invites White to build pawns on c3, d4 and e4, then attacks the center along the long diagonal.',
    white:
      'Protect d4 and use the center while it is mobile. A well-prepared d5 can shut out the g7 bishop.',
    black:
      'Bring pressure with …c5, …Nc6 and the bishop on g7. Look for tactics if the c3 pawn is overloaded.',
    history:
      'In Vienna in 1922, Ernst Grünfeld beat Alexander Alekhine with this defense. Alekhine tried it himself at the same event.',
    source: 'https://www.chess.com/openings/Grunfeld-Defense',
  },
  {
    id: 'catalan',
    name: 'Catalan Opening',
    eco: 'E00',
    moves: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O',
    idea: 'White combines the Queen’s Gambit pawn formation with a bishop on g2. Its long diagonal reaches b7 and the rook on a8.',
    white:
      'If Black takes on c4, consider how to recover it without blocking the bishop. Pressure on the queenside may be worth a temporary pawn.',
    black:
      'Choose whether to hold d5 or take c4. Keep b7 protected and look for a way to develop the light-squared bishop.',
    history:
      'The name recalls the 1929 Barcelona tournament and Savielly Tartakower. Earlier games show that the setup was already in use.',
    source: 'https://www.chess.com/openings/Catalan-Opening',
  },
  {
    id: 'english',
    name: 'English Opening',
    eco: 'A10',
    moves: 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2',
    idea: 'The c-pawn controls d5 from the flank. With …e5 the position resembles a Sicilian with colors reversed and an extra move for White.',
    white:
      'Coordinate Nc3 and Bg2 to put two pieces on d5. Choose the d-pawn’s destination after you see Black’s setup.',
    black:
      'Challenge the center with …d5 when it is safe. Keep an eye on the long diagonal after the d-pawn moves.',
    history:
      'Howard Staunton’s use of 1.c4 against Pierre de Saint-Amant gave the opening its English association. Mikhail Botvinnik helped revive it in the 1930s.',
    source: 'https://www.chess.com/openings/English-Opening',
  },
  {
    id: 'reti',
    name: 'Réti Opening',
    eco: 'A09',
    moves: 'Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O',
    idea: 'The knight stops …e5 and the c-pawn attacks d5. White waits to decide how far to push the central pawns.',
    white:
      'Develop the bishop to g2. If Black pushes …d4, consider b4 to gain space or e3 to challenge that pawn.',
    black:
      'If you keep the pawn on d5, reinforce it and develop. Advancing it gives space but also gives White a target.',
    history:
      'Richard Réti was a leading voice in the hypermodern school of the 1920s. His opening shows how pieces on the edges can influence the center.',
    source: 'https://www.chess.com/openings/Reti-Opening',
  },
  {
    id: 'bird',
    name: 'Bird’s Opening',
    eco: 'A02',
    moves: 'f4 d5 Nf3 Nf6 e3 g6 b3 Bg7 Bb2',
    idea: 'White takes a Dutch-style grip on e5 with an extra move. The exposed diagonal to the king makes early tactics especially important.',
    white: 'Use Nf3 and Bb2 to reinforce e5. Check for queen checks before moving more kingside pawns.',
    black:
      'Claim space with …d5. A bishop on g7 can challenge White’s bishop on b2 along the same diagonal.',
    history:
      'English master Henry Bird played 1.f4 frequently in the second half of the 1800s, including in games against some of the strongest players of his day.',
    source: 'https://www.chess.com/openings/Birds-Opening',
  },
  {
    id: 'petrov',
    name: 'Petrov’s Defense',
    eco: 'C42',
    moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5',
    idea: 'Black answers an attack on e5 with an attack on e4. The order of the next two moves matters more than the symmetry suggests.',
    white:
      'After 3.Nxe5 d6, retreat the knight and play d4 once Black recovers the pawn. The open e-file can make a rook very active.',
    black:
      'Play …d6 before recapturing on e4. Taking at once allows Qe2, and the knight can uncover a check if Black copies White again.',
    history:
      'The defense is named after Russian master Alexander Petrov, who studied it in the 19th century. Pedro Damiano had already written about the idea centuries earlier.',
    source: 'https://www.chess.com/openings/Petrovs-Defense',
  },
]
export type Opening = (typeof openings)[number]

export function notation(moves: string[]) {
  return moves.map((m, i) => (i % 2 === 0 ? String(i / 2 + 1) + '. ' + m : m)).join(' ')
}
export function normalizeQuery(input: string) {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]|\d+\.+/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, '')
}
