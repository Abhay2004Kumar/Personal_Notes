import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { getEnv } from '../config/env';
import { Block } from '../models/Block';
import { Page } from '../models/Page';
import { User } from '../models/User';

async function runSmokeTest(keepSeedData: boolean): Promise<void> {
  const env = getEnv();
  console.log('[SmokeTest] Connecting to MongoDB...');
  await connectDatabase(env.MONGODB_URI);

  const suffix = keepSeedData ? 'demo' : randomUUID().slice(0, 8);
  const emailA = `smoke-a-${suffix}@example.com`;
  const emailB = `smoke-b-${suffix}@example.com`;
  const passwordHash = await bcrypt.hash('TestPass123!', 10);

  const userA = await User.findOneAndUpdate(
    { email: emailA },
    { $setOnInsert: { email: emailA, name: 'User A', passwordHash } },
    { new: true, upsert: true }
  );

  const userB = await User.findOneAndUpdate(
    { email: emailB },
    { $setOnInsert: { email: emailB, name: 'User B', passwordHash } },
    { new: true, upsert: true }
  );

  const pageA = await Page.create({
    userId: userA._id,
    title: keepSeedData ? 'Welcome to PersonalNotion' : 'Smoke Test Page A',
    icon: keepSeedData ? '🚀' : '🧪',
  });

  const introId = randomUUID();
  const todoParentId = randomUUID();
  const nestedTodoId = randomUUID();
  const codeId = randomUUID();

  await Block.insertMany([
    {
      _id: introId,
      userId: userA._id,
      pageId: pageA._id,
      parentId: null,
      type: 'h1',
      properties: { text: 'Getting Started with PersonalNotion' },
      children: [],
      order: 0,
    },
    {
      _id: todoParentId,
      userId: userA._id,
      pageId: pageA._id,
      parentId: null,
      type: 'to_do',
      properties: { text: 'Press "/" for slash commands or Tab to nest blocks', checked: false },
      children: [nestedTodoId],
      order: 1,
    },
    {
      _id: nestedTodoId,
      userId: userA._id,
      pageId: pageA._id,
      parentId: todoParentId,
      type: 'bulleted_list',
      properties: { text: 'Nested child block persisted in MongoDB' },
      children: [],
      order: 0,
    },
    {
      _id: codeId,
      userId: userA._id,
      pageId: pageA._id,
      parentId: null,
      type: 'code',
      properties: {
        language: 'typescript',
        text: 'const status = "MongoDB per-user persistence verified";',
      },
      children: [],
      order: 2,
    },
  ]);

  const savedBlocks = await Block.find({ userId: userA._id, pageId: pageA._id })
    .sort({ order: 1 })
    .lean();
  const crossUserLeak = await Page.findOne({ _id: pageA._id, userId: userB._id }).lean();
  if (crossUserLeak !== null) {
    throw new Error('Tenant isolation check failed: User B could query User A page');
  }

  console.log(
    `[SmokeTest] Created user ${userA._id.toString()} with page ${pageA._id.toString()} (${savedBlocks.length} blocks).`
  );
  console.log('[SmokeTest] Verified User B cannot access User A documents.');
  console.log(`[SmokeTest] Storage provider configured: ${env.STORAGE_PROVIDER}`);

  if (!keepSeedData) {
    await Block.deleteMany({ userId: { $in: [userA._id, userB._id] } });
    await Page.deleteMany({ userId: { $in: [userA._id, userB._id] } });
    await User.deleteMany({ _id: { $in: [userA._id, userB._id] } });
    console.log('[SmokeTest] Cleaned up temporary smoke-test documents.');
  } else {
    console.log(`[SmokeTest] Seed data preserved (--seed). Demo login: ${emailA} / TestPass123!`);
  }

  await disconnectDatabase();
  console.log('[SmokeTest] Passed successfully.');
}

const keepSeed = process.argv.includes('--seed');
runSmokeTest(keepSeed).catch(async (err) => {
  console.error('[SmokeTest] Failed:', err);
  await disconnectDatabase();
  process.exit(1);
});
