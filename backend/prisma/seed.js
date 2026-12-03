import bcrypt from 'bcrypt';
import { createPrismaClient } from '../src/db.js';

const users = [
  {
    name: 'Ananya Rajesh Kulkarni',
    email: 'admin@roxiler.example.test',
    address: 'Prabhat Road, Deccan Gymkhana, Pune, Maharashtra 411004',
    role: 'ADMIN',
  },
  {
    name: 'Aarav Prakash Deshmukh',
    email: 'aarav@roxiler.example.test',
    address: 'Paud Road, Kothrud, Pune, Maharashtra 411038',
    role: 'USER',
  },
  {
    name: 'Meera Lakshmi Srinivasan',
    email: 'meera@roxiler.example.test',
    address: 'Jayanagar 4th Block, Bengaluru, Karnataka 560041',
    role: 'USER',
  },
  {
    name: 'Kabir Harish Chatterjee',
    email: 'kabir@roxiler.example.test',
    address: 'Lake Road, Ballygunge, Kolkata, West Bengal 700029',
    role: 'USER',
  },
  {
    name: 'Ishita Manish Bhattacharya',
    email: 'ishita@roxiler.example.test',
    address: 'Tilak Nagar, Chembur, Mumbai, Maharashtra 400089',
    role: 'USER',
  },
  {
    name: 'Vivaan Suresh Subramaniam',
    email: 'vivaan@roxiler.example.test',
    address: 'Third Street, Adyar, Chennai, Tamil Nadu 600020',
    role: 'USER',
  },
  {
    name: 'Raghav Madhav Bhandarkar',
    email: 'raghav@roxiler.example.test',
    address: 'Law College Road, Erandwane, Pune, Maharashtra 411004',
    role: 'STORE_OWNER',
  },
  {
    name: 'Nandini Suresh Krishnamurthy',
    email: 'nandini@roxiler.example.test',
    address: 'CMH Road, Indiranagar, Bengaluru, Karnataka 560038',
    role: 'STORE_OWNER',
  },
  {
    name: 'Devendra Ashok Viswanathan',
    email: 'devendra@roxiler.example.test',
    address: 'Tannery Road, Perambur, Chennai, Tamil Nadu 600011',
    role: 'STORE_OWNER',
  },
];

const stores = [
  {
    id: '80255bb0-324f-4c0f-81f3-000000000001',
    name: 'Deccan Daily Grocers',
    email: 'deccan-grocers@roxiler.example.test',
    address: 'Fergusson College Road, Shivajinagar, Pune, Maharashtra 411004',
    ownerEmail: 'raghav@roxiler.example.test',
    scores: [5, 4, 3],
  },
  {
    id: '80255bb0-324f-4c0f-81f3-000000000002',
    name: 'Malleswaram Home Essentials',
    email: 'malleswaram-home@roxiler.example.test',
    address: 'Sampige Road, Malleswaram, Bengaluru, Karnataka 560003',
    ownerEmail: 'nandini@roxiler.example.test',
    scores: [4, 5, 4],
  },
  {
    id: '80255bb0-324f-4c0f-81f3-000000000003',
    name: 'Adyar Stationery House',
    email: 'adyar-stationery@roxiler.example.test',
    address: 'Sardar Patel Road, Adyar, Chennai, Tamil Nadu 600020',
    ownerEmail: 'devendra@roxiler.example.test',
    scores: [3, 2, 4],
  },
  {
    id: '80255bb0-324f-4c0f-81f3-000000000004',
    name: 'Ballygunge Tea and Pantry',
    email: 'ballygunge-pantry@roxiler.example.test',
    address: 'Gariahat Road, Ballygunge, Kolkata, West Bengal 700019',
    ownerEmail: null,
    scores: [5, 4, 5],
  },
  {
    id: '80255bb0-324f-4c0f-81f3-000000000005',
    name: 'Chembur Market Books',
    email: 'chembur-books@roxiler.example.test',
    address: 'Central Avenue, Chembur East, Mumbai, Maharashtra 400071',
    ownerEmail: null,
    scores: [2, 1, 4],
  },
];

if (process.env.NODE_ENV === 'production') {
  throw new Error('The development seed cannot run with NODE_ENV=production.');
}

if (!process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL before running the development seed.');
}

const developmentPassword = 'RoxilerDev!2026';
const prisma = createPrismaClient(process.env.DATABASE_URL);

try {
  const hashedUsers = await Promise.all(
    users.map(async (user) => ({
      ...user,
      passwordHash: await bcrypt.hash(developmentPassword, 12),
    })),
  );
  const raterEmails = users
    .filter(({ role }) => role === 'USER')
    .map(({ email }) => email);

  const inserted = await prisma.$transaction(async (tx) => {
    const addedUsers = await tx.user.createMany({
      data: hashedUsers,
      skipDuplicates: true,
    });
    const persistedUsers = await tx.user.findMany({
      where: { email: { in: users.map(({ email }) => email) } },
      select: { email: true, id: true, role: true },
    });
    const usersByEmail = new Map(
      persistedUsers.map((user) => [user.email, user]),
    );

    for (const user of users) {
      if (usersByEmail.get(user.email)?.role !== user.role) {
        throw new Error(`Development seed role conflict for ${user.email}.`);
      }
    }

    const addedStores = await tx.store.createMany({
      data: stores.map(({ id, name, email, address, ownerEmail }) => ({
        id,
        name,
        email,
        address,
        ownerId: ownerEmail === null ? null : usersByEmail.get(ownerEmail).id,
      })),
      skipDuplicates: true,
    });
    const addedRatings = await tx.rating.createMany({
      data: stores.flatMap(({ id: storeId, scores }, storeIndex) =>
        scores.map((score, ratingIndex) => {
          const email =
            raterEmails[(storeIndex + ratingIndex) % raterEmails.length];
          return { storeId, userId: usersByEmail.get(email).id, score };
        }),
      ),
      skipDuplicates: true,
    });

    return {
      users: addedUsers.count,
      stores: addedStores.count,
      ratings: addedRatings.count,
    };
  });

  console.log(
    `Development seed inserted ${inserted.users} users, ${inserted.stores} stores, and ${inserted.ratings} ratings.`,
  );
} finally {
  await prisma.$disconnect();
}
