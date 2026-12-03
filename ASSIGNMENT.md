# Roxiler Systems FullStack Intern Coding Challenge

This is the user-supplied transcription provided as the authoritative requirements for Phase 8. The original assignment document was not supplied as a separate artifact.

```text
Tech Stack:
- Backend: ExpressJs / Loopback / NestJs.
- Database: PostgreSQL / MySQL.
- Frontend: ReactJs.

Requirements:
A web application allowing users to submit ratings from 1 to 5 for registered stores. A single login system for all roles. Normal users can register through a signup page.

System Administrator:
- Add new stores, normal users and admin users.
- Dashboard displaying total users, total stores and total submitted ratings.
- Create users with Name, Email, Password and Address.
- Store listing with Name, Email, Address and Rating.
- Normal and admin user listing with Name, Email, Address and Role.
- Apply filters on listings based on Name, Email, Address and Role where applicable.
- View details of all users, including Name, Email, Address and Role.
- If a user is a Store Owner, display their Rating.
- Log out.

Normal User:
- Sign up and log in.
- Signup fields: Name, Email, Address and Password.
- Update password after logging in.
- View all registered stores.
- Search stores by Name and Address.
- Store listings display Store Name, Address, Overall Rating, User's Submitted Rating, option to submit a rating and option to modify a submitted rating.
- Submit ratings between 1 and 5 for individual stores.
- Log out.

Store Owner:
- Log in.
- Update password after logging in.
- Dashboard displaying users who submitted ratings for their store.
- See the average rating of their store.
- Log out.

Form Validations:
- Name: minimum 20 characters, maximum 60 characters.
- Address: maximum 400 characters.
- Password: 8–16 characters, at least one uppercase letter and one special character.
- Email: standard email validation.

Additional Notes:
- All tables should support ascending and descending sorting for key fields such as Name and Email.
- Follow frontend and backend development best practices.
- Database schema design should adhere to best practices.
```
