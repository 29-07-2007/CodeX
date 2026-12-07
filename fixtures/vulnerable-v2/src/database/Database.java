package college.database;

import java.sql.*;

public class Database {
    private Connection conn;

    public Database(Connection conn) {
        this.conn = conn;
    }

    public ResultSet findStudent(javax.servlet.http.HttpServletRequest request) throws SQLException {
        String name = request.getParameter("name");
        PreparedStatement ps = conn.prepareStatement("SELECT * FROM students WHERE name = ?");
        ps.setString(1, name);
        return ps.executeQuery();
    }

    public void audit(String user) {
        System.out.println("login attempt user=" + user);
    }
}
