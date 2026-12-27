// Les filtres sont partageables. Seule la position précise reste dans l’onglet.
export function calendarHash(state, focus) {
  const params = new URLSearchParams();
  if (state.calMode === 'poule') {
    params.set('vue', 'poule');
    if (state.pouleTeam) params.set('equipe', state.pouleTeam);
    else if (state.pouleJ) params.set('j', state.pouleJ);
  } else {
    params.set('vue', 'club');
    if (state.calWhen !== 'next') params.set('periode', state.calWhen);
    if (state.calWhere !== 'all') params.set('lieu', state.calWhere);
  }
  if (focus) params.set('match', focus);
  return '#calendrier?' + params;
}

export function calendarFilters(hash, model, preferred = 'team') {
  const q = new URLSearchParams(hash.split('?')[1]);
  const match = model.byCode.get(q.get('match'));
  const focus = match && model.isOurs(match) ? match.code : null;
  const calMode = q.has('vue') ? (q.get('vue') === 'poule' ? 'poule' : 'team') : preferred;
  const finished = model.ours.length && model.ours.every(m => m.played);
  return {
    calMode, focus,
    calWhen: ['next', 'played', 'all'].includes(q.get('periode')) ? q.get('periode') : finished || focus && match.played ? 'played' : 'next',
    calWhere: ['home', 'away'].includes(q.get('lieu')) ? q.get('lieu') : 'all',
    pouleJ: model.journees.includes(+q.get('j')) ? +q.get('j') : null,
    pouleTeam: model.teams.includes(q.get('equipe')) ? q.get('equipe') : ''
  };
}
