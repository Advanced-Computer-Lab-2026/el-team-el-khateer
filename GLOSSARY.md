# GUC Advising and Scheduling

A web system for the German University in Cairo (GUC) where students get their weekly schedules, and Advisors and Coordinators build, review and process them each term.

## People

**Normal Student**:
A student who follows a standard study group and receives a ready-made schedule.
_Avoid_: Regular student

**Advising Student**:
A student who needs an individually built schedule because of probation, failed or unattended courses, an undeclared major, or a transfer.
_Avoid_: Probation student (probation is only one advising reason)

**Advisor**:
A staff member who builds and maintains schedules for Advising Students. Any Advisor can see every Advising Student, and each Advising Student has one assigned Advisor.

**Coordinator**:
A staff member who oversees all students, approves requests and manages standard schedules.

**Administrator**:
A staff member who manages accounts, terms, the course catalogue and course offerings, and has read-only access to schedules.

## Schedules

**Standard Schedule**:
The processed weekly schedule a Normal Student receives from the standard group they are assigned to.
_Avoid_: Student schedule (ambiguous with the Advising Schedule)

**Standard Group**:
A template of courses and slots for one major, semester and study group in a term.
_Avoid_: Template (in user-facing wording)

**Advising Schedule**:
The individually built schedule of one Advising Student for one term. It is the only schedule record for Advising Students, from first draft through processing.
_Avoid_: Draft schedule (a draft is only one of its states)

**Schedule State**:
Where an Advising Schedule is in its life: Draft, Ready for Student Review, Processed, or back to Draft after being Reopened.

**Slot**:
One lecture, tutorial or lab group of a course offering, with a day, time, room and capacity.

**Course Offering**:
A catalogue course delivered in one term, with its Slots, instructors and eligible major and semester groups. Only published offerings can be scheduled.

**Mandatory Course**:
A failed or unattended course the student must take unless a removal is approved.

## Requests and changes

**Whole-Schedule Swap**:
A Normal Student's request to exchange their whole Standard Schedule with another student in a different group who has exactly the same courses.
_Avoid_: Group change

**Slot-Change Request**:
An Advising Student's request, made while the Advising Schedule is Ready for Student Review, to replace one assigned Slot. A staff member decides it.

**Mandatory-Course Removal Request**:
An Advisor's request to take a course off a student's mandatory list, decided by the Coordinator.

**Workflow Status**:
The status of a student's scheduling progress, always worked out from completed actions and never set by hand.
_Avoid_: Schedule status (that is the Schedule State)

**Blocking Step**:
The next action that must happen before a student's workflow can move on.

## Extra hours and money

**Extra Hours**:
Credit hours above a student's standard allowance, taken only after the Coordinator approves them.

**Extra-Hours Request**:
An Advisor's request for Extra Hours for one Advising Student, with courses and an itemised cost.

**Settlement**:
How an approved Extra-Hours Request is paid: pay now, or add to the next university installment.

**Deferred Charge**:
The amount added to a student's next installment when they choose to settle later.

**Wallet**:
A student's balance in the system, credited by refunds and debited by payments.

**Cancelled Request**:
An approved Extra-Hours Request that a Coordinator or Administrator has cancelled so its charge can be reversed.

**Reversal**:
Refunding a paid charge to the Wallet, or removing an unpaid Deferred Charge, for a Cancelled Request. It also takes back the Extra Hours.

## Graduation

**Graduation Plan**:
An Advisor's assignment of every remaining course of an Advising Student to one of the next Winter, Spring or Summer terms. It is private while a Draft and read-only once submitted.

**Exit Exam**:
An approved replacement for the one failed course that cannot be repeated before graduation.

**Term Slot**:
One of the three upcoming terms, Winter, Spring and Summer, that a Graduation Plan assigns courses to.
