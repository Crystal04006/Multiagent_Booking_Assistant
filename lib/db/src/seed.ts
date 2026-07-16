import { db, doctorsTable, slotsTable, pool } from "./index";

const DOCTORS = [
  {
    name: "Dr. Maria Alvarez",
    specialty: "Family Medicine",
    insurancePlans: ["Aetna", "Blue Cross Blue Shield", "UnitedHealthcare", "Cigna"],
  },
  {
    name: "Dr. James Whitfield",
    specialty: "Family Medicine",
    insurancePlans: ["Aetna", "Kaiser Permanente", "Medicare"],
  },
  {
    name: "Dr. Priya Nair",
    specialty: "Pediatrics",
    insurancePlans: ["Blue Cross Blue Shield", "UnitedHealthcare", "Cigna", "Medicaid"],
  },
  {
    name: "Dr. Samuel Cho",
    specialty: "Pediatrics",
    insurancePlans: ["Aetna", "Blue Cross Blue Shield", "Kaiser Permanente"],
  },
  {
    name: "Dr. Linda Okafor",
    specialty: "Internal Medicine",
    insurancePlans: ["UnitedHealthcare", "Cigna", "Medicare", "Medicaid"],
  },
];

const HOURLY_TIMES = [
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
];

function toDateString(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

async function seed() {
  console.log("Seeding doctors...");
  const insertedDoctors = await db.insert(doctorsTable).values(DOCTORS).returning();

  console.log("Seeding slots for the next 14 days...");
  const slotRows: {
    doctorId: number;
    date: string;
    time: string;
    status: "open" | "booked";
  }[] = [];

  for (const doctor of insertedDoctors) {
    for (let dayOffset = 1; dayOffset <= 14; dayOffset++) {
      const date = toDateString(dayOffset);
      const dayOfWeek = new Date(date).getUTCDay();
      // Closed Sundays (0); Saturday (6) only has morning slots.
      if (dayOfWeek === 0) continue;
      const times = dayOfWeek === 6 ? HOURLY_TIMES.slice(0, 4) : HOURLY_TIMES;

      for (const time of times) {
        // Pre-book a handful of slots so the schedule isn't wide open.
        const prebooked = (dayOffset + time.length + doctor.id) % 5 === 0;
        slotRows.push({
          doctorId: doctor.id,
          date,
          time,
          status: prebooked ? "booked" : "open",
        });
      }
    }
  }

  await db.insert(slotsTable).values(slotRows);

  console.log(
    `Seeded ${insertedDoctors.length} doctors and ${slotRows.length} slots.`,
  );
}

seed()
  .then(() => pool.end())
  .catch((err) => {
    console.error(err);
    return pool.end().finally(() => process.exit(1));
  });
