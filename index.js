// Minimal SlotSwapper backend - Express + better-sqlite3
const express = require('express');
const bodyParser = require('body-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DATABASE_URL || path.join(__dirname, 'data.db');
const JWT_SECRET = process.env.JWT_SECRET || 'devsecret';
const PORT = process.env.PORT || 4000;

const db = new Database(DB_PATH);
const app = express();
app.use(bodyParser.json());

// Initialize DB
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT UNIQUE,
  password_hash TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  start_time INTEGER,
  end_time INTEGER,
  status TEXT,
  owner_id INTEGER,
  FOREIGN KEY(owner_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS swap_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER,
  responder_id INTEGER,
  my_slot_id INTEGER,
  their_slot_id INTEGER,
  status TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`);

// Helpers
function generateToken(user){
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

function authMiddleware(req,res,next){
  const auth = req.headers.authorization;
  if(!auth) return res.status(401).json({ error: 'No token' });
  const token = auth.split(' ')[1];
  try{
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  }catch(e){
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// Auth
app.post('/api/auth/signup', (req,res)=>{
  const { name, email, password } = req.body;
  if(!email || !password) return res.status(400).json({ error: 'Missing' });
  const hash = bcrypt.hashSync(password, 8);
  try{
    const stmt = db.prepare('INSERT INTO users (name,email,password_hash) VALUES (?,?,?)');
    const info = stmt.run(name, email, hash);
    const user = { id: info.lastInsertRowid, name, email };
    const token = generateToken(user);
    res.json({ token, user });
  }catch(e){
    res.status(400).json({ error: 'Email exists or invalid' });
  }
});

app.post('/api/auth/login', (req,res)=>{
  const { email, password } = req.body;
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if(!row) return res.status(400).json({ error: 'Invalid credentials' });
  const ok = bcrypt.compareSync(password, row.password_hash);
  if(!ok) return res.status(400).json({ error: 'Invalid credentials' });
  const token = generateToken({ id: row.id, email: row.email });
  res.json({ token, user: { id: row.id, name: row.name, email: row.email } });
});

// Events CRUD
app.get('/api/events', authMiddleware, (req,res)=>{
  const events = db.prepare('SELECT * FROM events WHERE owner_id = ?').all(req.user.id);
  res.json(events);
});

app.post('/api/events', authMiddleware, (req,res)=>{
  const { title, startTime, endTime } = req.body;
  const status = 'BUSY';
  const stmt = db.prepare('INSERT INTO events (title,start_time,end_time,status,owner_id) VALUES (?,?,?,?,?)');
  const info = stmt.run(title, Date.parse(startTime) || startTime, Date.parse(endTime) || endTime, status, req.user.id);
  const e = db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid);
  res.json(e);
});

app.put('/api/events/:id', authMiddleware, (req,res)=>{
  const id = Number(req.params.id);
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if(!ev || ev.owner_id !== req.user.id) return res.status(404).json({ error: 'Not found or not owner' });
  const { title, startTime, endTime } = req.body;
  db.prepare('UPDATE events SET title = ?, start_time = ?, end_time = ? WHERE id = ?')
    .run(title || ev.title, startTime ? Date.parse(startTime) : ev.start_time, endTime ? Date.parse(endTime) : ev.end_time, id);
  res.json(db.prepare('SELECT * FROM events WHERE id = ?').get(id));
});

app.delete('/api/events/:id', authMiddleware, (req,res)=>{
  const id = Number(req.params.id);
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if(!ev || ev.owner_id !== req.user.id) return res.status(404).json({ error: 'Not found or not owner' });
  db.prepare('DELETE FROM events WHERE id = ?').run(id);
  res.json({ success: true });
});

app.patch('/api/events/:id/status', authMiddleware, (req,res)=>{
  const id = Number(req.params.id);
  const { status } = req.body;
  const ev = db.prepare('SELECT * FROM events WHERE id = ?').get(id);
  if(!ev || ev.owner_id !== req.user.id) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE events SET status = ? WHERE id = ?').run(status, id);
  res.json(db.prepare('SELECT * FROM events WHERE id = ?').get(id));
});

// Swappable slots
app.get('/api/swappable-slots', authMiddleware, (req,res)=>{
  const rows = db.prepare('SELECT e.*, u.name as owner_name FROM events e JOIN users u ON e.owner_id = u.id WHERE e.status = ? AND e.owner_id != ?').all('SWAPPABLE', req.user.id);
  res.json(rows);
});

// Create swap request
app.post('/api/swap-request', authMiddleware, (req,res)=>{
  const { mySlotId, theirSlotId } = req.body;
  const mySlot = db.prepare('SELECT * FROM events WHERE id = ?').get(mySlotId);
  const theirSlot = db.prepare('SELECT * FROM events WHERE id = ?').get(theirSlotId);
  if(!mySlot || !theirSlot) return res.status(400).json({ error: 'Slot missing' });
  if(mySlot.owner_id !== req.user.id) return res.status(403).json({ error: 'Not your slot' });
  if(mySlot.status !== 'SWAPPABLE' || theirSlot.status !== 'SWAPPABLE') return res.status(400).json({ error: 'Slots must be SWAPPABLE' });

  const insert = db.prepare('INSERT INTO swap_requests (requester_id,responder_id,my_slot_id,their_slot_id,status) VALUES (?,?,?,?,?)');
  const info = insert.run(req.user.id, theirSlot.owner_id, mySlotId, theirSlotId, 'PENDING');

  db.prepare('UPDATE events SET status = ? WHERE id IN (?,?)').run('SWAP_PENDING', mySlotId, theirSlotId);

  const reqRow = db.prepare('SELECT * FROM swap_requests WHERE id = ?').get(info.lastInsertRowid);
  res.json(reqRow);
});

// Respond to swap
app.post('/api/swap-response/:requestId', authMiddleware, (req,res)=>{
  const requestId = Number(req.params.requestId);
  const { accept } = req.body;
  const sr = db.prepare('SELECT * FROM swap_requests WHERE id = ?').get(requestId);
  if(!sr) return res.status(404).json({ error: 'Not found' });

  const theirSlot = db.prepare('SELECT * FROM events WHERE id = ?').get(sr.their_slot_id);
  if(!theirSlot || theirSlot.owner_id !== req.user.id) return res.status(403).json({ error: 'Not authorized' });

  if(!accept){
    db.prepare('UPDATE swap_requests SET status = ? WHERE id = ?').run('REJECTED', requestId);
    db.prepare('UPDATE events SET status = ? WHERE id IN (?,?)').run('SWAPPABLE', sr.my_slot_id, sr.their_slot_id);
    return res.json({ status: 'REJECTED' });
  }

  try{
    const mySlot = db.prepare('SELECT * FROM events WHERE id = ?').get(sr.my_slot_id);
    const theirSlotRow = db.prepare('SELECT * FROM events WHERE id = ?').get(sr.their_slot_id);
    db.prepare('UPDATE events SET owner_id = ?, status = ? WHERE id = ?').run(theirSlotRow.owner_id, 'BUSY', mySlot.id);
    db.prepare('UPDATE events SET owner_id = ?, status = ? WHERE id = ?').run(mySlot.owner_id, 'BUSY', theirSlotRow.id);
    db.prepare('UPDATE swap_requests SET status = ? WHERE id = ?').run('ACCEPTED', requestId);
    return res.json({ status: 'ACCEPTED' });
  }catch(e){
    return res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/swap-requests', authMiddleware, (req,res)=>{
  const incoming = db.prepare(`SELECT sr.*, u.name as requester_name FROM swap_requests sr JOIN users u ON sr.requester_id = u.id WHERE sr.responder_id = ?`).all(req.user.id);
  const outgoing = db.prepare(`SELECT sr.*, u.name as responder_name FROM swap_requests sr JOIN users u ON sr.responder_id = u.id WHERE sr.requester_id = ?`).all(req.user.id);
  res.json({ incoming, outgoing });
});

// Serve frontend static files (optional)
app.use('/', express.static(path.join(__dirname, '..', 'frontend')));

app.listen(PORT, ()=> console.log('SlotSwapper backend listening on', PORT));
