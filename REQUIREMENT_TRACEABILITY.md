# ECMS Requirement Traceability Matrix

Sources: SRS_Examination_Cell_Management_System.docx sections 3.2 and 3.3; Examination_Cell_Documentation.docx functional requirements, three DFD images, and six data-store entries. The SRS document contains unrelated embedded survey images; those were not treated as ECMS requirements. Institution-specific references in the academic SRS are preserved as source context and are not applied to the institution-independent application.
## College demonstration

Isolated PostgreSQL API checks exercised six of the eleven numbered modules in the functional requirements document, or 54.5% by module count. This count includes the two authentication modules. The historical SRS estimate below uses different exclusions and partial weighting.

| Document section | Demonstration action |
|---|---|
| 1. Student registration and authentication | Register with an active department, then sign in with student email. |
| 2. Faculty login and authentication | Have the administrator create faculty accounts, then sign in with a faculty ID. |
| 6. Examination timetable | Add a course, date, time and hall to the exam. Submit a student registration, then view the student timetable. |
| 7. Question papers and scrutiny | Upload a practice paper as faculty, assign a second faculty member as the administrator, then have the reviewer open and approve the paper. |
| 8. Seating plans | Allocate a registered student to a hall and seat as faculty, publish, and show the seat from the student account. |
| 9. Attendance and UFM | Save faculty attendance and report an incident. Show the record and its evidence to the administrator. |

For setup, use **Admin → Departments** for departments, academic sessions and halls, **Admin → Users** to add the two faculty accounts, and **Admin → Courses** to create the course and assign the author to it for the exam's academic session. Set the exam registration window to the rehearsal day. Use records created manually for the demonstration. Pending registration is sufficient for these workflows. The checks exercised API behavior and permission boundaries. Browser acceptance, payment completion and XLSX case execution remain outside this verification.

## Earlier SRS coverage method

Coverage method: each of the nine functional modules in SRS 3.2.3–3.2.11 has equal weight. “Implemented” counts 1, “Partial” counts 0.5, and “Missing” counts 0. Student registration/authentication (3.2.1) and faculty authentication (3.2.2) are excluded. NFR and DFD/data-dictionary rows are tracked but excluded from the functional percentage. Frontend/backend/database status is static inspection; tests remain Not Run. Estimate is not verified operational coverage.

**Static estimated coverage: 50.0% (4.5/9 weighted bundles).**

| Requirement ID | Requirement description | Module | Frontend | Backend | Database | Testing | Overall | Remaining work |
|---|---|---|---|---|---|---|---|---|
| 3.2.1 | Student registration and authentication | Student auth | Implemented | Implemented | Implemented | Not Run | N/A | Excluded from eligible functionality percentage. |
| 3.2.2 | Faculty login and authentication | Faculty auth | Implemented | Implemented | Implemented | Not Run | N/A | Faculty login exists; specification describes Faculty ID/password while UI/API login behavior should be confirmed. |
| 3.2.3 | Student exam registration submission, validation and persistent registration/payment record | Exam registration | Implemented | Implemented | Implemented | Partial: isolated API checks | Partial | Core workflow exists; inspect enrollment verification and exact DFD schedule/hall validation; runtime not tested. |
| 3.2.4 | Dispatch payment request and store gateway-verified payment status | Fee/payment | Partial | Partial | Implemented | Not Run | Partial | Fee calculation and signed webhook scaffolding exist; provider adapter deferred by user; successful payment processing unavailable. |
| 3.2.5 | Issue hall ticket from verified registration and exam schedule | Hall tickets | Implemented | Implemented | Implemented | Partial: isolated API checks | Partial | PDF generation/routes exist; eligibility and runtime paths require test execution. |
| 3.2.6 | Maintain schedules and issue student timetables | Timetable | Implemented | Implemented | Implemented | Partial: isolated API checks | Partial | CRUD and student timetable paths exist; conflict checks and output require testing. |
| 3.2.7 | Faculty question paper submission, scrutiny and approved storage | Question papers | Implemented | Implemented | Implemented | Not Run | Partial | Workflow is implemented in source; reviewer routing and secured retrieval require runtime verification. |
| 3.2.8 | Faculty seating submission, persistent log and student access | Seating | Implemented | Implemented | Implemented | Partial: isolated API checks | Partial | Plan/allocation APIs and student view exist; conflict/eligibility behavior requires testing. |
| 3.2.9 | Attendance and UFM submission and persistent records | Attendance/UFM | Implemented | Implemented | Implemented | Partial: isolated API checks | Partial | Routes and UI exist; evidence access and rule integration need verification. |
| 3.2.10 | Marks submission; attendance/UFM validation; confirmation to faculty | Marks | Implemented | Implemented | Implemented | Partial: isolated API checks | Partial | Faculty entry and admin verification routes exist; SRS absent/UFM restrictions need tests. |
| 3.2.11 | Store confirmed marks/grades and issue published results/grade cards | Results/grade cards | Implemented | Implemented | Implemented | Not Run | Partial | Result publication and PDF routes exist; grade rules, ownership, and runtime require testing. |
| 3.3.1 | Correctness | Non-functional | Partial | Partial | Implemented | Not Run | Partial | Eligibility logic exists; measure via workflow tests. |
| 3.3.2 | Portability | Non-functional | Partial | N/A | N/A | Not Run | Partial | Responsive web client and Node/SQLite exist; browser/OS matrix not tested. |
| 3.3.3 | Efficiency (3s pages / 10s PDFs) | Non-functional | Partial | Partial | N/A | Not Run | Partial | No performance measurements performed. |
| 3.3.4 | Usability | Non-functional | Partial | N/A | N/A | Not Run | Partial | Pages provide forms/loading/empty states; usability study not performed. |
| 3.3.5 | Reusability | Non-functional | Partial | Partial | N/A | Not Run | Partial | Reusable API/UI components exist; payment adapter interface not complete. |
| 3.3.6 | Reliability and daily backup | Non-functional | N/A | Partial | Partial | Not Run | Partial | Transactions exist; automated daily backup/restore not established. |
| 3.3.7 | Maintainability and configurable rules | Non-functional | Partial | Partial | Implemented | Not Run | Partial | Fee and grading configuration exist; verify schedule/rules changes and logging. |
| 3.3.8 | Security: hashes, TLS, role/document restrictions, no card/bank storage | Non-functional | Partial | Partial | Partial | Not Run | Partial | Recent auth/file changes applied; HTTPS deployment and full ACL/security checks remain. |
| 3.3.9 | Availability >=99% | Non-functional | N/A | Partial | N/A | Not Run | Partial | No availability monitoring/measurement available. |
| 3.3.10 | Scalability around 500 concurrent users | Non-functional | N/A | Partial | Partial | Not Run | Partial | SQLite/Express architecture exists; no load testing performed. |
| DD-01..06 | Six logical data stores from Data Dictionary | Database/data dictionary | N/A | Implemented | Implemented | Not Run | Partial | Mapped to relational tables below; detailed field-level DFD flow audit remains. |
| DFD-L0..L2 | External entities, processes and flows in context, level 1 and level 2 diagrams | DFD alignment | Partial | Partial | Partial | Not Run | Partial | Route/data-store crosswalk is documented below; integration and flow-balance tests remain. |

## Data Dictionary store mapping

| Logical store | Existing tables |
|---|---|
| User Credentials DB | users, student_profiles, faculty_profiles |
| Registration & Payment DB | exam_registrations, exam_registration_courses, payment_transactions |
| Question Paper & Schedule DB | question_papers, examinations, examination_courses |
| Seating, Attendance & UFM DB | seating_plans, seating_allocations, attendance_records, ufm_records |
| Marks & Results DB | marks, grading_systems, grade_rules, results, grade_cards |
| Registration, Course & Fee DB | courses, departments, academic_sessions, semesters, examination_types, fee_structures, halls, course_faculty |

## DFD process and flow crosswalk

| Diagram process/flow | Existing implementation mapping | Status/remaining check |
|---|---|---|
| Level 0: Student | Authentication: `/api/auth`; registration/payment: `/api/registrations`; hall ticket/timetable: `/api/halltickets`, `/api/examinations`; results/grade cards: `/api/marks` | Partial; execute student end-to-end flow tests. |
| Level 0: Faculty | Authentication: `/api/auth`; papers: `/api/questionpapers`; seating/attendance/UFM: `/api/seating`; marks: `/api/marks` | Partial; verify faculty ID/login expectation, course authorization and flow outputs. |
| Level 0: Payment Gateway | Signed callback route: `/api/registrations/payment/webhook` | Deferred; provider implementation is out of scope per user, so no successful payment flow is operational. |
| Level 1 process 1.0 / D1 | User registration/authentication / users and role profile tables | Implemented in source; isolated auth and active-account tests remain. |
| Level 1 process 2.0 / D2, D6 | Exam registration/payment / registration, transaction, course, fee and schedule tables | Partial; registration and fee calculation exist; payment dispatch/verified provider status is deferred. |
| Level 1 process 3.0 / D2, D3 | Hall ticket and timetable from registration and schedule data | Partial; PDF and timetable routes exist; eligibility/output tests remain. |
| Level 1 process 4.0 / D3 | Question-paper upload, scrutiny and approved paper | Partial; workflow exists; confirm faculty scrutiny routing and protected file retrieval. |
| Level 1 process 5.0 / D4 | Seating, attendance and UFM records | Partial; CRUD exists; validate allocation conflicts, roster coverage and access. |
| Level 1 process 6.0 / D4, D5 | Attendance/UFM checks, marks verification, results and grade cards | Partial; workflows exist; test absent/UFM rules, confirmation and publication. |
| Level 2 processes 1.2.1–1.2.2 | Enrollment/student validation and course/schedule/hall validation in `/api/registrations` | Partial; verify each field/relationship against DFD and its negative cases. |
| Level 2 process 1.2.3 | Fee calculation from configured fee structures | Implemented in source; compare calculations to isolated test vectors. |
| Level 2 process 1.2.4 | Payment request/status recording | Deferred; no provider adapter or success state without verified callback. |
