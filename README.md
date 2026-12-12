# TraceGuard V2

### Document Leak Attribution & Recipient-Specific Fingerprinting

**Identify. Investigate. Protect.**

TraceGuard is a document leak attribution platform designed to help organisations investigate the potential source of confidential document leaks.

It generates recipient-specific copies of documents using embedded digital fingerprints. When a document is discovered outside its intended distribution, TraceGuard analyses the file, examines its embedded fingerprint markers, and compares the recovered evidence against previously issued documents to identify a potential match.

Built with React, TypeScript and Node.js, TraceGuard V2 evolves the original command-line prototype into a full-stack application with project management, recipient administration, document generation and leak investigation workflows.

---

## ✨ Features

### 📁 Project Management
- Create and manage multiple document distribution projects.
- Organise projects by name, description and status.
- Maintain original documents and their distribution records.
- Monitor project activity through a central dashboard.

### 👥 Recipient Management
- Maintain recipient information within individual projects.
- Manage recipient names, email addresses and contact details.
- Generate individually fingerprinted copies for each recipient.

### 🔏 Document Fingerprinting
- Generate unique recipient-specific fingerprint identifiers.
- Embed invisible zero-width Unicode markers into supported documents.
- Preserve recipient-to-fingerprint associations for subsequent investigations.
- Generate individual document copies for distribution.

### 📄 Multi-Format Document Support
TraceGuard V2 supports three document formats:

| Format | Extension |
|---|---|
| Plain Text | `.txt` |
| Microsoft Word | `.docx` |
| Portable Document Format | `.pdf` |

### 🔍 Leak Investigation
- Upload a suspected leaked document for analysis.
- Extract embedded fingerprint markers.
- Inspect document structures and metadata for TraceGuard identifiers.
- Compare recovered identifiers against previously generated documents.
- Review matching evidence, integrity checks and investigation results.
- Identify potential recipient matches or inconclusive results.

### 🔐 Account & Session Management
- User registration and authentication.
- Organisation-based project separation.
- Password hashing and session management.
- View and manage active sessions.

### 📊 Dashboard
- Monitor total projects.
- Track registered recipients.
- View generated document statistics.
- Monitor leak investigation activity.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Build Tool | Vite |
| Backend | Node.js, Express.js |
| Authentication | Express middleware, Node.js Crypto |
| Document Processing | Custom fingerprinting engine, JSZip |
| Data Storage | Local JSON database and file storage |
| Icons & Animation | Lucide React, Motion |

---

## 🏗️ Architecture

TraceGuard follows a full-stack client-server architecture.

```text
TraceGuard V2
│
├── Frontend
│   ├── Dashboard
│   ├── Authentication
│   ├── Project Management
│   ├── Recipient Management
│   ├── Document Generation
│   └── Leak Investigation
│
├── Backend
│   ├── Authentication & Sessions
│   ├── Project APIs
│   ├── Document Processing
│   ├── Fingerprint Generation
│   └── Investigation Engine
│
├── Fingerprinting Engine
│   ├── Zero-Width Encoding
│   ├── Document Embedding
│   ├── Fingerprint Extraction
│   └── Evidence Matching
│
└── Local Storage
    ├── Organisation & User Records
    ├── Project Data
    ├── Recipient Records
    ├── Fingerprint Records
    └── Document Files
```

---

## 🚀 Getting Started

You can run TraceGuard V2 locally on your machine.

### Prerequisites

- Node.js (a recent version compatible with Vite 8)
- npm
- Git

### Installation

**1. Clone the repository**

```bash
git clone https://github.com/Ousnik-Pradhan/TraceGuard-V2.git
```

**2. Navigate to the project directory**

```bash
cd TraceGuard-V2
```

**3. Install dependencies**

```bash
npm install
```

**4. Start the development server**

```bash
npm run dev
```

**5. Open the application**

Visit:

```text
http://localhost:3000
```

Register an account and start creating your first project.

---

## 🔬 How It Works

**01. Create a Project**

Create a project for a confidential document or distribution campaign.

**02. Add Recipients**

Register the intended recipients who will receive individual copies.

**03. Upload the Original Document**

Upload a supported TXT, DOCX or PDF document.

**04. Generate Fingerprinted Copies**

TraceGuard generates a unique fingerprint identifier for each recipient and embeds corresponding markers into their individual document copies.

**05. Distribute the Documents**

Download the generated copies and distribute them to their intended recipients.

**06. Investigate a Leak**

If a copy is discovered outside its intended distribution, upload it to the investigation module.

**07. Analyse the Evidence**

TraceGuard examines available fingerprint markers and compares them with its stored distribution records to identify a potential match.

---

## 🔒 Privacy & Security

TraceGuard V2 currently uses local JSON-based storage and local file storage.

- Document processing is handled by the application backend.
- Passwords are stored as salted hashes using Node.js `scrypt`.
- Session tokens are signed using HMAC-SHA256.
- Project and investigation records are associated with organisation identifiers.
- Runtime data is stored in the local `.data/` directory.

**Important:** Local storage does not automatically make an application secure. Production deployment requires additional security hardening, persistent secret management, secure transport, backups, access-control testing and appropriate file-upload protections.

Do not use this prototype to process highly sensitive organisational documents in a public deployment without an independent security review.

---

## ⚠️ Limitations & Disclaimer

TraceGuard is an experimental document leak attribution prototype, not a certified digital forensics platform.

- Fingerprint markers may be removed or damaged through editing, copying, formatting, document conversion, OCR or printing and scanning.
- A successful fingerprint match identifies a generated recipient-specific copy, not necessarily the person who performed the leak.
- Fingerprint checksums are used for consistency checking and should not be interpreted as cryptographic proof of authenticity.
- Investigation results are evidence-based leads and must be corroborated independently.
- A missing fingerprint does not establish that a document was never distributed through TraceGuard.

TraceGuard should support an investigation, not independently determine responsibility or culpability.

---

## 🗺️ Project Roadmap

Potential future development directions:

- [ ] Persistent production-grade database.
- [ ] Stronger document fingerprinting and tamper detection.
- [ ] Expanded document format compatibility.
- [ ] Advanced investigation and evidence reporting.
- [ ] Secure email-based document distribution.
- [ ] WhatsApp distribution integration.
- [ ] Organisation-level roles and permissions.
- [ ] Cloud deployment and secure multi-tenant infrastructure.
- [ ] Audit logs and investigation history exports.

---

## 👨‍💻 Developer

**Ousnik Pradhan**

TraceGuard is an independent software development project exploring document security, digital fingerprinting and leak attribution.

---

## 📜 License

See the [LICENSE](LICENSE) file for licensing information.

---

<p align="center">
  **TraceGuard V2**
  <br/>
  <i>Making confidential document distribution more traceable.</i>
</p>
