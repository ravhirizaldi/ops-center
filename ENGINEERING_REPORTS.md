# Engineering Labs → Engineering Reports

**Product decision record · 26 December 2026 · Planned, not implemented**

**Inventory decision (Option C):** The end customer owns one shared infrastructure inventory in Directory. Projects and recurring services select the items their contracts cover. Several contracts can cover the same item. Do not create separate copies of that item for each project or report.

Engineers currently use their own document templates. The goal is one professional reporting standard across the company, with room for different technologies, contractual requirements and ways of presenting evidence. The existing manual deliverable often combines routine health checks with incidents, timelines and root cause analysis (RCA). Keep that combined deliverable.

## Agreed direction

- **One reporting workspace, two entry points.** Engineering Labs → Engineering Reports manages reports, templates and the inspection library. Project or recurring service → Reports opens the same records in context. Each official report belongs to a project or recurring service.
- **Two kinds of work, three deliverables.** Preventive maintenance and incidents can each be reported separately or combined into a consolidated report for a period. Record an incident once and reuse it.
- **Controlled hybrid editor.** Administrators standardize appearance and required sections. Engineers build the technical content from structured inspections, editable explanations, commands, actual output, measurements, screenshots and configuration changes. Evidence can be inline, grouped or both, depending on the project.
- **Bilingual downloads.** Choose English or Bahasa Indonesia at download time from one technical record. Both system text and engineer-written content matter.
- **Direct and subcontract reporting.** The end customer, upstream contracting party and company doing the work can be different. Support an upstream handover that the partner can rebrand for its customer.
- **Professional downloadable documents.** PDF is the official output; editable Word (DOCX) supports handover. Staff send documents by email outside OPS CENTER. No customer portal, external signing link or automatic email delivery.
- **Company and member identity.** Include the appropriate company logo, office address and contact details. Each member manages their own signature. Multiple engineers can contribute to one report.

## Customer inventory and contract scope

Use the existing **Directory → Clients** record as the end customer. An upstream is the contracting party on a subcontract, not the owner of the customer's equipment. A report should offer only the infrastructure in its project's scope, not every item the customer owns.

```text
Client: Customer C
  Inventory: ESXi-01, Firewall-01, Zimbra cluster, Backup service
  Project: Email implementation      → ESXi-01, Zimbra cluster
  Service: Managed email             → Zimbra cluster, Backup service
  Service: Infrastructure support    → ESXi-01, Firewall-01, Backup service
```

The Zimbra cluster has one identity across implementation and maintenance. The service can have its own PO, upstream, inspections and reporting requirements. Removing a scope association must not delete the inventory item or alter earlier reports. Keep permissions on project reports, incident details and evidence independent of shared inventory membership.

Inventory should cover physical equipment, VMs, clusters, applications, networks, cloud resources and logical services. Suggested fields: stable identifier, display name, category, technology, location, responsible engineer, version and applicable inspection modules. Manufacturer, model and serial number apply only where relevant. Keep inspection results, dated observations and findings as history rather than overwriting them with the latest state.

## Reporting workflow

1. Select the project or service, reporting period, related events and in-scope inventory. Start from its template or the previous period.
2. Prefill client, upstream, customer PIC, project code, contract dates, service coverage, PM/PIC, engineers, maintenance dates and locations. Include PO and quotation references only when appropriate for the recipient.
3. Assign sections to individuals, teams or a mix. Reuse the existing active-member selection behavior. Invite several engineers to complete one deliverable.
4. Review related tasks, recorded Daily Activities, actual work times and evidence. A scheduled event alone is not proof of completed maintenance. Choose what belongs in the report.
5. Complete inspections, document changes, link incidents and collect findings. The PM or reviewer checks missing required content, language, recipient, branding and evidence in the printable preview.
6. Sign and finalize the approved revision. Store its PDF in the associated project's **Documents** with appropriate access and version history. Download for manual delivery.

**Next period:** Reuse scope, section structure, engineers, checklists, commands and layout. Show prior measurements as comparison values and carry open findings forward for review. Never prefill current results, completed checks, new evidence, signatures or approvals from a prior report.

## Report contents

### Preventive Maintenance Report (PMR)

Recommended order: cover, document control and revisions, contents, executive summary, objectives and scope, personnel, infrastructure overview, health summary, detailed inspections, maintenance activities and configuration changes, trends, findings, recommendations, outstanding actions, conclusion, signatures and appendices. Omit irrelevant optional sections.

An inspection can capture expected condition, actual result, unit, previous value, threshold, status, evidence, observations and recommendations. Support text, number, percentage, dates, measurements, checklists, tables and **Not applicable**. Thresholds can vary by technology and contract. Explain any manual status override. Derive summary counts and charts from the recorded checks.

### Incident Report (IR)

- Identity: incident ID, title, category, severity, status, affected services and inventory, project, reporter, engineers, work mode, related task and external ticket.
- Timeline: when impact began, report received, acknowledgement, investigation, actions, restoration, resolution and confirmation. Record timestamps, time zone and responsible people. Distinguish actual downtime from response, restoration and resolution times. Evaluate SLA only with defined contractual targets and coverage.
- Impact and investigation: affected users, business and technical impact, troubleshooting, supporting evidence, workaround, permanent resolution and verification.
- RCA: distinguish **confirmed**, **suspected** and **pending**. Allow a narrative, 5 Whys or another appropriate analysis. Do not force a conclusion to finish a report.
- Corrective and preventive actions: owner, target date, status, linked tasks and lessons learned.

### Consolidated Maintenance Report (CMR)

Combine the period's maintenance and health summary with an incident summary, individual timelines and RCAs, outstanding incidents, recommendations and follow-up actions. Allow detailed incident sections or individual reports as appendices. Review inclusion before export. Preserve the version included in a finalized report even if the original incident is updated later.

**Shared findings:** Give each finding an ID, affected item, description, evidence, business impact, severity, recommendation, owner, due date, status and prior-report reference. Optionally create or link an OPS CENTER task. Keep unresolved findings visible across periods.

## Templates and engineering editor

| Layer                 | Purpose                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Document layout       | Administrator-controlled typography, branding, page layout, mandatory sections and signature placement                                  |
| Report template       | Standard maintenance, incident or consolidated structure and required fields                                                            |
| Inspection library    | Reusable checks and procedures maintained by authorized technical leads and engineers                                                   |
| Project configuration | Select modules, inventory, frequency, reviewer, deadline, required evidence, RCA rules, branding, default language and signature policy |

Modules must be configurable without a software release. Examples include physical servers, VMware, storage, UPS, Linux, Windows, network devices, firewalls, Zimbra, Active Directory, web services, databases, Docker, Kubernetes, cloud services, backup and disaster recovery. A single document may combine several technologies.

**Editor proposal:** On desktop, use a document outline, editing area and properties panel. Provide autosave, draft recovery, concurrent edit protection, section progress, preview and export. Allow engineers to add, reorder, duplicate and remove optional blocks while respecting locked requirements. Use existing OPS CENTER light/dark themes and desktop/tablet conventions.

### Technical blocks and evidence

- **Narrative:** headings, paragraphs, numbered procedures, callouts, captions, attachments and page breaks.
- **Structured results:** inspections, checklists, tables, charts, findings, recommendations and saved Engineering Calculator results.
- **Command / CLI:** title, platform or syntax, command, separate actual output, interpretation and evidence. Preserve whitespace, multiline input and alignment. Allow direct entry or insertion from Command Cookbook. Import instructions and commands only; illustrative Cookbook output is never actual evidence. The editor documents commands; it does not run them on customer systems.
- **Configuration change:** target, reason, timestamp, engineer, change reference, before state, procedure and commands, actual output, after state or diff, verification, impact, rollback information and outcome. This is engineering content, separate from application change logs.
- **Evidence:** attach to an individual check, group under a technology section, or place in a numbered appendix with references. Mix layouts within a report. Support clipboard paste, drag-and-drop, multiple images, captions, ordering, full-width and two-column layouts. Proposed image tools include cropping, arrows, highlights, text and permanent redaction on exported copies. Restrict access to originals.

Example: for Zimbra, show a service verification command with its actual CLI output and interpretation, then a storage measurement with an inline screenshot. Group other monitoring screenshots at the end of the Zimbra section. If the engineer changed a setting, include the before/after values and verification separately from the health check.

## Document identity, export and approvals

**Company profile:** legal and trading names, high-resolution logo, office address including city, province, postal code and country, telephone, email, website, brand colors, letterhead, footer, confidentiality statement and disclaimer. Proposed support for multiple offices with a default address.

| Export profile | Intended use                                                                 |
| -------------- | ---------------------------------------------------------------------------- |
| Direct         | Our company reports to the end customer                                      |
| Subcontract    | Our company reports to the upstream, identifying the end customer separately |
| Co-branded     | Both companies appear where authorized                                       |
| White-label    | Authorized upstream identity for its customer                                |
| Neutral        | Editable handover without provider branding or signatures                    |

Choose the audience separately from the visual profile. Distinguish customer-facing, upstream-only and internal content. Exclude internal notes by default from external deliverables. Review commercial references, names, CLI output, screenshots, attachments, filenames and document metadata for the selected recipient. Changing a logo alone is insufficient.

**Languages:** Localize labels, headings, dates, units and status terms. Keep reviewed English and Indonesian versions of narrative text tied to the same technical facts. Flag missing or outdated translations before release. Preserve commands, raw outputs, identifiers and product names. Translation assistance is optional and requires a separate decision.

**Signatures:** Members can draw or upload, preview, replace and remove their own signature. A signature block includes the signer's name, position, company, role and date. Each member signs explicitly for the exact revision, language, branding and included content. Record signer and time. Do not let others apply a member's signature or automatically copy approvals to editable or rebranded versions. Changes require fresh approval and must preserve earlier finalized documents.

**Proposed lifecycle:** Draft → Engineering complete → In review → Approved and signed → Finalized. Reviewers can return a draft for revision. Delivery and customer acknowledgement may be recorded manually if needed. Keep document numbers, revision history, audit records and immutable final copies, including the company details, inventory and evidence as presented at signing.

**PDF standard:** A4 portrait and landscape, embedded fonts, crisp logos, restrained corporate styling, searchable text, table of contents and bookmarks, running headers and footers, page X of Y, figure and table numbering, repeated table headers, readable CLI wrapping and sensible page breaks. Preview the actual printable layout. Mark drafts and apply confidentiality labels. Corporate is the proposed default; Technical and Executive are potential variants.

## Where to resume

The agreed product direction above is the basis for planning. Exact fields, screen layouts, workflow states and implementation sequence are proposals. No database, API or rendering technology has been selected.

1. Define the customer inventory, project scope, report permissions and historical snapshots alongside company profiles and member signatures.
2. Specify templates, inspections, incidents and the consolidated report using a representative direct project and an upstream contract.
3. Design bilingual PDF/DOCX output, approval and signature handling together so reviewers see exactly what they sign.
4. Settle optional enhancements separately: personal snippets, additional layouts, XLSX or ZIP exports, translation assistance and certificate-based signing.

The shared inventory may later support diagramming, lifecycle tracking and the CVE Advisory Center. Those are separate initiatives.
