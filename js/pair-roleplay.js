// 마음잇기 AI — 👥 '짝꿍 2인 1태블릿' 역할극 카드 상태 빌더

export function buildPairRoleplayState(scenario, swapped = false) {
  if (!scenario) return null;
  const scripts = Array.isArray(scenario.scripts) && scenario.scripts.length >= 2
    ? scenario.scripts
    : [
      { role: '나', lines: [scenario.compare?.kind || '내 마음을 차분하게 말해 볼게.'] },
      { role: '친구', lines: ['말해 줘서 고마워. 네 마음을 이제 알았어.'] },
    ];

  const slotAScript = swapped ? scripts[1] : scripts[0];
  const slotBScript = swapped ? scripts[0] : scripts[1];

  const linesA = Array.isArray(slotAScript.lines) ? slotAScript.lines : [];
  const linesB = Array.isArray(slotBScript.lines) ? slotBScript.lines : [];
  const maxLen = Math.max(linesA.length, linesB.length);

  const turns = [];
  for (let i = 0; i < maxLen; i++) {
    if (linesA[i]) {
      turns.push({
        turnIndex: turns.length,
        speakerSlot: 'A',
        roleName: slotAScript.role || '나',
        line: linesA[i],
        lineIdx: i,
      });
    }
    if (linesB[i]) {
      turns.push({
        turnIndex: turns.length,
        speakerSlot: 'B',
        roleName: slotBScript.role || '친구',
        line: linesB[i],
        lineIdx: i,
      });
    }
  }

  return {
    roleA: {
      slot: 'A',
      role: slotAScript.role || '나',
      lines: linesA,
    },
    roleB: {
      slot: 'B',
      role: slotBScript.role || '친구',
      lines: linesB,
    },
    turns,
    swapped: Boolean(swapped),
    coachingTip: '마주 보고 앉았다면 위쪽 ‘180° 마주보기 회전’을 켜 보세요! 차례가 반짝이는 학생이 소리 내어 읽어 봅시다.',
  };
}
