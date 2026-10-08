 const csvValidator = {
    /**
     * Validates a single row from the CSV.
     * Returns { isValid: boolean, errors: string[] }
     */
    validateCourseRow(row, rowIndex) {
      const errors = [];
      const { code, name, creditHours, type } = row;

      // 1. Basic presence check
      if (!code || !name) {
        errors.push(`Row ${rowIndex}: Course code and name are required.`);
        return { isValid: false, errors };
      }

      // 2. Course Code format (e.g., CSEN 101)
      const codeRegex = /^[A-Z]{3,4}\s\d{3}$/;
      if (!codeRegex.test(code)) {
        errors.push(`Row ${rowIndex}: Invalid code format "${code}". Expected format: "CSEN 101"`);
      }

      // 3. Credit Hours must be a positive number
      if (!creditHours || isNaN(creditHours) || parseInt(creditHours) < 1) {
        errors.push(`Row ${rowIndex}: Credit hours must be a positive number.`);
      }

      // 4. Course Type must be one of the allowed enums
      const allowedTypes = ['core', 'elective', 'huma'];
      if (!allowedTypes.includes(type?.toLowerCase())) {
        errors.push(`Row ${rowIndex}: Invalid type "${type}". Must be core, elective, or huma.`);
      }

      return {
        isValid: errors.length === 0,
        errors: errors
      };
    }
  };

  module.exports = csvValidator;