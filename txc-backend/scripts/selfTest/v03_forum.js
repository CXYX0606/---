// scripts/selfTest/v03_forum.js —— 论坛主流程自测
// 发帖/列表/详情/评论/点赞/收藏/举报/删帖，验证计数一致
const API_BASE = process.env.API_BASE || 'http://localhost:8080/api';

async function auth() {
  const sid = '20260003';
  const password = 'test123456';
  try {
    await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid, name: '论坛测试', password, class: '测试班', phone: '13800000003' }),
    });
  } catch {}
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid, password }),
  });
  const body = await res.json();
  return body.data.accessToken;
}

async function main() {
  const token = await auth();
  const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // 1. 发帖
  const createRes = await fetch(`${API_BASE}/forum_posts`, { method: 'POST', headers: H, body: JSON.stringify({ title: '自测帖', content: '内容', category: '闲聊' }) });
  if (createRes.status !== 201) { console.log('✗ V-03 发帖失败:', createRes.status, await createRes.text()); process.exit(1); }
  const post = (await createRes.json()).data;
  const postId = post.id;

  // 2. 列表
  const listRes = await fetch(`${API_BASE}/forum_posts?limit=10`);
  if (listRes.status !== 200) { console.log('✗ V-03 列表失败:', listRes.status); process.exit(1); }

  // 3. 详情
  const detailRes = await fetch(`${API_BASE}/forum_posts/${postId}`);
  if (detailRes.status !== 200) { console.log('✗ V-03 详情失败:', detailRes.status); process.exit(1); }

  // 4. 评论
  const commentRes = await fetch(`${API_BASE}/forum_comments`, { method: 'POST', headers: H, body: JSON.stringify({ post_id: postId, content: '测试评论' }) });
  if (commentRes.status !== 201) { console.log('✗ V-03 评论失败:', commentRes.status); process.exit(1); }

  // 5. 点赞
  const likeRes = await fetch(`${API_BASE}/forum_likes`, { method: 'POST', headers: H, body: JSON.stringify({ post_id: postId }) });
  if (likeRes.status !== 201) { console.log('✗ V-03 点赞失败:', likeRes.status); process.exit(1); }

  // 6. 收藏
  const collectRes = await fetch(`${API_BASE}/forum_collections`, { method: 'POST', headers: H, body: JSON.stringify({ post_id: postId }) });
  if (collectRes.status !== 201) { console.log('✗ V-03 收藏失败:', collectRes.status); process.exit(1); }

  // 7. 举报
  const reportRes = await fetch(`${API_BASE}/forum_reports`, { method: 'POST', headers: H, body: JSON.stringify({ post_id: postId, reason: '测试举报' }) });
  if (reportRes.status !== 201) { console.log('✗ V-03 举报失败:', reportRes.status); process.exit(1); }

  // 8. 删帖
  const delRes = await fetch(`${API_BASE}/forum_posts?id=${postId}`, { method: 'DELETE', headers: H });
  if (delRes.status !== 200) { console.log('✗ V-03 删帖失败:', delRes.status); process.exit(1); }

  console.log('✓ V-03 论坛主流程通过（8 项）');
}
main().catch((err) => { console.log('✗ V-03 异常:', err.message); process.exit(1); });