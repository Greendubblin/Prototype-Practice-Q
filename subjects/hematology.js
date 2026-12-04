// Hematology question bank.
// Required per question: q (text), options (up to 5 choices), answer (position of the
// correct choice, counting from 0). Optional: id, explanation, topic, exam, caveat, image.
// The questions below are FORMAT EXAMPLES only. They will be replaced with the real bank.
addSubject({
  id: "hematology",
  title: "Hematology",
  description: "Hematopoietic system practice questions",
  questions: [
    {
      id: "ex1",
      q: "EXAMPLE: A question with an explanation, a topic and an exam year.",
      options: ["Option A", "Option B", "Option C", "Option D", "Option E"],
      answer: 1,
      explanation: "The explanation appears after answering in practice mode, and in the review.",
      topic: "Example topic 1",
      exam: "2024"
    },
    {
      id: "ex2",
      q: "EXAMPLE: A modified multiple choice item.\n1. Statement one\n2. Statement two\n3. Statement three",
      options: ["1 only", "1 and 2", "2 and 3", "All of the above"],
      answer: 3,
      topic: "Example topic 2",
      exam: "2025",
      caveat: "Example note for a questionable item, such as a contested answer key."
    },
    {
      id: "ex3",
      q: "EXAMPLE: A true or false item with no extra fields.",
      options: ["True", "False"],
      answer: 0
    }
  ]
});
