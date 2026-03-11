// Use environment variable if set, otherwise use Render production URL
const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://dl-mcq-generator.onrender.com';

export default API_BASE_URL;
