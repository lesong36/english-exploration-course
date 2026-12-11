function createStudyPaper(article, onChange) {
  const papers = new Map();
  const checklist = [...article.querySelectorAll('input.review, input.reviewCheck, input.rev')];
  const headingSelector = 'h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]';
  const questionSelector = 'fieldset,.calcrow,.question,.exercise,.checkrow,div.q,li.q,.quizrow,.quiz-row,.quizline,.quiz > details';
  const textOf = node => node?.textContent.replace(/\s+/g, ' ').trim() || '';
  let chapter = {id: 'start', title: ''};
  let number = 0;

  function apply(paper, open, format) {
    paper.toggle.setAttribute('aria-expanded', String(open));
    paper.toggle.textContent = open ? '收起草稿纸' : '展开草稿纸';
    paper.surface.hidden = !open;
    paper.format.hidden = !open;
    paper.format.value = format;
    paper.surface.dataset.format = format;
  }

  const items = [...article.querySelectorAll(headingSelector + ',' + questionSelector)];
  // Some lessons use a single quiz that replaces its question on every turn.
  // Put its paper outside the replaceable content.
  if (!items.some(element => element.matches(questionSelector))) {
    const next = [...article.querySelectorAll('button')].find(button => button.textContent.includes('下一题'));
    const quiz = next?.closest('.widget,.visual,.interactive') || article.lastElementChild;
    if (quiz) items.push(quiz);
  }
  for (const element of items) {
    if (element.matches(headingSelector)) {
      chapter = {id: element.id, title: textOf(element)};
      number = 0;
      continue;
    }
    if (element.querySelector(questionSelector)) continue;
    if (element.matches('.checkrow') && !element.querySelector('details')) continue;
    number += 1;
    const key = 'paper-' + chapter.id + '-' + number;
    const title = textOf(element.querySelector('legend,p,label')) || chapter.title + ' · 第' + number + '题';
    const wrap = document.createElement('div');
    wrap.className = 'sx-paper';
    const controls = document.createElement('div');
    controls.className = 'sx-paper-controls';
    controls.setAttribute('data-ink-control', '');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', 'sx-' + key);
    const format = document.createElement('select');
    format.setAttribute('aria-label', '草稿纸样式');
    format.append(new Option('方格纸', 'grid'), new Option('空白纸', 'plain'));
    const surface = document.createElement('div');
    surface.id = 'sx-' + key;
    surface.className = 'sx-paper-surface';
    surface.dataset.scratchKey = key;
    surface.setAttribute('role', 'group');
    surface.setAttribute('aria-label', '第' + number + '题草稿纸');
    controls.append(toggle, format);
    wrap.append(controls, surface);
    element.after(wrap);
    const paper = {key, chapter, title, element, toggle, format, surface};
    papers.set(key, paper);
    apply(paper, false, 'grid');
    toggle.addEventListener('click', () => {
      apply(paper, surface.hidden, format.value);
      onChange();
    });
    format.addEventListener('change', () => {
      apply(paper, true, format.value);
      onChange();
    });
  }

  function getState() {
    const state = {};
    for (const paper of papers.values()) {
      if (!paper.surface.hidden || paper.format.value !== 'grid') {
        state[paper.key] = {open: !paper.surface.hidden, format: paper.format.value};
      }
    }
    return state;
  }

  function restore(state) {
    for (const paper of papers.values()) {
      const value = state?.[paper.key];
      apply(paper, value?.open === true, value?.format === 'plain' ? 'plain' : 'grid');
    }
  }

  function getExercises() {
    const questions = [];
    for (const {key, chapter, title, element} of papers.values()) {
      const entry = {key, chapter: chapter.title, title};
      const input = element.querySelector('input');
      if (input) {
        entry.answer = input.type === 'radio'
          ? textOf(element.querySelector('input:checked')?.closest('label'))
          : input.value.trim();
        entry.answered = entry.answer !== '';
      }
      const feedback = element.querySelector('.feedback');
      if (feedback && !feedback.hidden && textOf(feedback)) entry.feedback = textOf(feedback);
      const references = [...element.querySelectorAll('details')];
      if (references.length) {
        entry.referenceOpen = references.some(detail => detail.open);
        entry.openReferences = references.filter(detail => detail.open).map(detail => textOf(detail.querySelector('summary')));
      }
      questions.push(entry);
    }
    return {questions, checklist: checklist.map(input => ({
      id: input.id, title: textOf(input.closest('label')), checked: input.checked
    }))};
  }

  return {getState, restore, getExercises};
}
