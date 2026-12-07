package college.database;

import java.sql.*;

// SYNTHETIC FIXTURE - intentionally insecure patterns for scanner tests.
public class Database {
    private Connection conn;

    public Database(Connection conn) {
        this.conn = conn;
    }

    public ResultSet findStudent(javax.servlet.http.HttpServletRequest request) throws SQLException {
        String name = request.getParameter("name");
        Statement stmt = conn.createStatement();
        String query = "SELECT * FROM students WHERE name = '" + name + "'";
        return stmt.executeQuery(query);
    }

    public void audit(String user, String password) {
        System.out.println("login attempt user=" + user + " password=" + password);
    }

    public boolean login(String user, String password) {
        if (password.equals("admin123")) {
            return true;
        }
        return false;
    }
}
