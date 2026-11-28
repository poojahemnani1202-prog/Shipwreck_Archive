# Shipwreck Archive – Web Application

A database-driven web application for managing and exploring information about historical shipwrecks, vessels, expeditions, divers, artifacts, and underwater archaeological discoveries.

## About the Project

Shipwreck Archive is a DBMS project developed to demonstrate how a relational database can be used to store, organize, retrieve, and manage information related to shipwrecks.

The application provides a web-based interface that allows users to explore shipwreck records, view related information, manage database tables, and execute predefined database queries.

## Technologies Used

- **Frontend:** HTML, CSS, JavaScript
- **Backend:** Python, Flask
- **Database:** PostgreSQL
- **Database Connectivity:** Psycopg 3
- **Version Control:** Git and GitHub

## Features

- View an overview of the shipwreck database.
- Browse shipwreck records and related information.
- View the database schema.
- Manage database tables with CRUD operations (Create, Read, Update, Delete).
- Execute predefined SQL queries.
- Maintain relationships between different database entities.
- Store and retrieve information using PostgreSQL.

## Screenshots

### Homepage
![Homepage](screenshots/homepage.png)

### Dashboard
![Dashboard](screenshots/dashboard.png)

### Shipwreck Records
![Wrecks](screenshots/wrecks.png)

## Database Structure

The database contains the following major tables:

1. Locations
2. Organizations
3. Wrecks
4. Vessels_History
5. Divers
6. Permits
7. Expeditions
8. Expedition_Divers
9. Artifacts
10. Artifact_Custody
11. Condition_Surveys
12. Expedition_Findings

These tables help organize information about shipwreck locations, vessels, archaeological expeditions, artifacts, and related records.

## Project Structure

```text
shipwreck-archive-web/
│
├── app.py
├── db.py
├── shipwreck_postgres_setup.sql
├── .gitignore
│
├── static/
│   ├── app.js
│   └── styles.css
│
└── templates/
    └── index.html
```

## Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/poojahemnani1202-prog/Shipwreck_Archive.git
```

### 2. Navigate to the Project Folder

```bash
cd Shipwreck_Archive
```

### 3. Install Dependencies

Install Flask and Psycopg:

```bash
pip install Flask "psycopg[binary]"
```

### 4. Set Up PostgreSQL

- Install and open PostgreSQL.
- Create a database for the project.
- Execute the SQL commands in `shipwreck_postgres_setup.sql` to create the required tables and database structure.

### 5. Configure Database Connection

Create a local `db_config.json` file in the project folder.

Configure it with your PostgreSQL connection details in the format expected by `db.py`.

**Note:** Your database configuration file is excluded from GitHub to protect credentials. Do not upload your actual database password.

### 6. Run the Application

From the parent directory, execute:

```bash
python shipwreck-archive-web/app.py
```

Open your browser and visit:

```text
http://127.0.0.1:5000
```

## API Endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/` | GET | Load the main application |
| `/api/schema` | GET | Retrieve database schema |
| `/api/overview` | GET | Display database overview |
| `/api/wrecks` | GET | Retrieve shipwreck records |
| `/api/wrecks/<id>` | GET | Retrieve a specific shipwreck |
| `/api/operations` | GET | Retrieve database operations |
| `/api/tables/<table_name>` | GET | Retrieve table records |
| `/api/tables/<table_name>` | POST | Insert records |
| `/api/tables/<table_name>` | PUT | Update records |
| `/api/tables/<table_name>` | DELETE | Delete records |
| `/api/queries/presets` | GET | Retrieve predefined queries |
| `/api/queries/run` | POST | Execute a query |
| `/api/reset-db` | POST | Reset database |

## Learning Outcomes

Through this project, we explored:

- Relational database design.
- Database connectivity using Python.
- SQL queries and database operations.
- Primary keys and foreign key relationships.
- CRUD operations.
- Integration of frontend and backend technologies.
- Development of a database-driven web application.

## Future Enhancements

- User authentication and role-based access.
- Interactive maps showing shipwreck locations.
- Image galleries for artifacts and shipwrecks.
- Advanced search and filtering.
- Improved data visualization and reporting.

---

**Project Name:** Shipwreck Archive

**Project Type:** Database Management System (DBMS) Project

**Repository:** [GitHub – Shipwreck Archive](https://github.com/poojahemnani1202-prog/Shipwreck_Archive)
