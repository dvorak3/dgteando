export function localDate(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function activityDate(offsetDays = 0) {
  const [year, month, day] = localDate(offsetDays).split('-');
  return `${day}/${month}/${year}`;
}

export async function answerEveryExamQuestion(page) {
  const correctAnswers = await page.evaluate(async () => {
    const response = await fetch('data/test_001.json');
    const data = await response.json();
    return data.preguntas.map((question) => question.correcta);
  });
  const questionCount = await page.locator('#preguntasContainer article').count();
  for (let index = 0; index < questionCount; index += 1) {
    const answerIndex = index < correctAnswers.length ? correctAnswers[index] : 0;
    await page.locator(`input[name="p_${index}"][value="${answerIndex}"]`).check();
  }
}
