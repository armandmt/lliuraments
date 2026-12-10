import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Resolve data/lliuraments.json from this file, never the current directory.
const dataPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "data",
  "lliuraments.json",
);

/**
 * Read and parse the data file. It is read on every call and never written.
 */
function readData() {
  const contents = readFileSync(dataPath, "utf8");
  return JSON.parse(contents);
}

/**
 * Lowercase a text and strip its accents so "Júlia" and "julia" compare equal.
 */
function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Return the student for a valid id, or an error object.
 */
function resolveStudent(data, studentId) {
  if (!Number.isInteger(studentId)) {
    return { error: "studentId must be an integer" };
  }

  const student = data.students.find((item) => item.id === studentId);
  if (student === undefined) {
    return { error: "student not found" };
  }

  return { student };
}

/**
 * Group a student's deliveries by practice id.
 */
function deliveriesByPractice(data, studentId) {
  const dates = new Map();
  for (const delivery of data.deliveries) {
    if (delivery.studentId === studentId) {
      dates.set(delivery.practiceId, delivery.date);
    }
  }
  return dates;
}

/**
 * Find a student by full name or first name, ignoring case and accents.
 */
export function get_student_by_name({ name } = {}) {
  try {
    if (typeof name !== "string" || name.trim() === "") {
      return { error: "name must be a non-empty string" };
    }

    const data = readData();
    const target = normalizeText(name);

    const student = data.students.find((item) => {
      const fullName = normalizeText(item.name);
      const firstName = fullName.split(/\s+/)[0];
      return fullName === target || firstName === target;
    });

    if (student === undefined) {
      return { error: "student not found" };
    }

    return student;
  } catch (error) {
    return { error: error.message };
  }
}

/**
 * Count delivered, late and pending practices for a student.
 */
export function get_student_summary({ studentId } = {}) {
  try {
    const data = readData();
    const resolved = resolveStudent(data, studentId);
    if (resolved.error !== undefined) {
      return { error: resolved.error };
    }

    const dates = deliveriesByPractice(data, studentId);

    let delivered = 0;
    let late = 0;
    let pending = 0;

    for (const practice of data.practices) {
      const date = dates.get(practice.id);
      if (date === undefined) {
        pending += 1;
      } else if (date > practice.dueDate) {
        late += 1;
      } else {
        delivered += 1;
      }
    }

    return { studentId, delivered, late, pending };
  } catch (error) {
    return { error: error.message };
  }
}

/**
 * List the practices a student has not delivered yet.
 */
export function get_pending_practices({ studentId } = {}) {
  try {
    const data = readData();
    const resolved = resolveStudent(data, studentId);
    if (resolved.error !== undefined) {
      return { error: resolved.error };
    }

    const dates = deliveriesByPractice(data, studentId);
    const practices = data.practices
      .filter((practice) => !dates.has(practice.id))
      .map((practice) => ({
        id: practice.id,
        title: practice.title,
        dueDate: practice.dueDate,
      }));

    return { studentId, practices };
  } catch (error) {
    return { error: error.message };
  }
}

export const TOOLS = {
  get_student_by_name,
  get_student_summary,
  get_pending_practices,
};

export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "get_student_by_name",
      description:
        "Find a student by full name or first name, ignoring case and accents. Use this first to turn a student's name into a student id; the id in the returned student is the studentId required by get_student_summary and get_pending_practices.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: {
            type: "string",
            description:
              "The student's full name or just their first name, for example \"Júlia\" or \"Júlia Serra\".",
          },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_student_summary",
      description:
        "Count how many practices a student has delivered on time, delivered late, and still has pending. Use it when you need an overview of one student's progress. Pass the id returned by get_student_by_name as studentId.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          studentId: {
            type: "integer",
            description:
              "The student's numeric id, obtained from get_student_by_name.",
          },
        },
        required: ["studentId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_pending_practices",
      description:
        "List the practices a student has not delivered yet, including id, title and due date for each one. Use it to find out what is still missing. Pass the id returned by get_student_by_name as studentId.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          studentId: {
            type: "integer",
            description:
              "The student's numeric id, obtained from get_student_by_name.",
          },
        },
        required: ["studentId"],
      },
    },
  },
];
