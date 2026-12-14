import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(SERVER_DIR, "../../../data/lliuraments.json");

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function validateDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(
      `Invalid date "${String(date)}": expected a real date in YYYY-MM-DD format.`
    );
  }

  const [year, month, day] = date.split("-").map(Number);
  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31
  ];

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
    throw new Error(
      `Invalid date "${date}": expected a real date in YYYY-MM-DD format.`
    );
  }

  return date;
}

function findStudent(data, studentId) {
  const student = data.students.find((item) => item.id === studentId);
  if (!student) {
    throw new Error(`Student with id ${studentId} does not exist.`);
  }
  return student;
}

function findPractice(data, practiceId) {
  const practice = data.practices.find((item) => item.id === practiceId);
  if (!practice) {
    throw new Error(`Practice with id ${practiceId} does not exist.`);
  }
  return practice;
}

export function listPending(data, group) {
  const students =
    group === undefined
      ? data.students
      : data.students.filter((student) => student.group === group);

  const delivered = new Set(
    data.deliveries.map(
      (delivery) => `${delivery.studentId}:${delivery.practiceId}`
    )
  );

  return students.map((student) => ({
    studentId: student.id,
    name: student.name,
    group: student.group,
    pending: data.practices
      .filter(
        (practice) => !delivered.has(`${student.id}:${practice.id}`)
      )
      .map((practice) => ({
        practiceId: practice.id,
        title: practice.title,
        dueDate: practice.dueDate
      }))
  }));
}

export function validateNewDelivery(data, { studentId, practiceId, date }) {
  const student = findStudent(data, studentId);
  const practice = findPractice(data, practiceId);
  validateDate(date);

  const alreadyDelivered = data.deliveries.some(
    (delivery) =>
      delivery.studentId === studentId &&
      delivery.practiceId === practiceId
  );
  if (alreadyDelivered) {
    throw new Error(
      `Student ${studentId} (${student.name}) has already delivered practice ${practiceId} (${practice.title}).`
    );
  }

  return { studentId, practiceId, date };
}

export function addDelivery(data, deliveryInput) {
  const delivery = validateNewDelivery(data, deliveryInput);
  data.deliveries.push(delivery);
  return delivery;
}

export function removeDelivery(data, { studentId, practiceId }) {
  findStudent(data, studentId);
  findPractice(data, practiceId);

  const index = data.deliveries.findIndex(
    (delivery) =>
      delivery.studentId === studentId &&
      delivery.practiceId === practiceId
  );
  if (index === -1) {
    throw new Error(
      `Delivery does not exist: student ${studentId} has not delivered practice ${practiceId}.`
    );
  }

  const [removed] = data.deliveries.splice(index, 1);
  return removed;
}

async function readData() {
  const raw = await readFile(DATA_PATH, "utf8");
  return JSON.parse(raw);
}

async function writeData(data) {
  await writeFile(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function runSafely(action) {
  try {
    return { content: [{ type: "text", text: await action() }] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { isError: true, content: [{ type: "text", text: message }] };
  }
}

export function createDeliveriesServer() {
  const server = new McpServer({
    name: "deliveries",
    version: "1.0.0"
  });

  server.registerTool(
    "list_pending",
    {
      title: "List pending practices",
      description:
        "List, for every student (or only students in a group), the practices not delivered yet.",
      inputSchema: {
        group: z
          .string()
          .optional()
          .describe("Optional group name to filter students by, for example 2H.")
      }
    },
    async ({ group }) =>
      runSafely(async () => {
        const data = await readData();
        return JSON.stringify(listPending(data, group), null, 2);
      })
  );

  server.registerTool(
    "add_delivery",
    {
      title: "Add a delivery",
      description:
        "Record that a student delivered a practice on a date in YYYY-MM-DD format.",
      inputSchema: {
        studentId: z.number().int().describe("Student id."),
        practiceId: z.number().int().describe("Practice id."),
        date: z.string().describe("Delivery date in YYYY-MM-DD format.")
      }
    },
    async ({ studentId, practiceId, date }) =>
      runSafely(async () => {
        const data = await readData();
        const delivery = addDelivery(data, { studentId, practiceId, date });
        await writeData(data);
        const student = data.students.find((item) => item.id === studentId);
        const practice = data.practices.find((item) => item.id === practiceId);
        return `Added delivery: ${student.name} (student ${studentId}) delivered "${practice.title}" (practice ${practiceId}) on ${delivery.date}.`;
      })
  );

  server.registerTool(
    "remove_delivery",
    {
      title: "Remove a delivery",
      description:
        "Remove the delivery of a practice by a student.",
      inputSchema: {
        studentId: z.number().int().describe("Student id."),
        practiceId: z.number().int().describe("Practice id.")
      }
    },
    async ({ studentId, practiceId }) =>
      runSafely(async () => {
        const data = await readData();
        const removed = removeDelivery(data, { studentId, practiceId });
        await writeData(data);
        return `Removed delivery: student ${studentId} and practice ${practiceId} (previous date ${removed.date}).`;
      })
  );

  return server;
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const server = createDeliveriesServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
