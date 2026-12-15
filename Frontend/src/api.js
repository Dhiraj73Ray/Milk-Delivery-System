import axios from "axios"

const api = axios.create({
  baseURL: "https://milk-delivery-api-wyue.onrender.com",
  // baseURL: "http://127.0.0.1:8000",
  withCredentials: true, // 👈 Tells Axios to send/receive HttpOnly cookies
})

// Request interceptor removed (browser handles the cookie automatically)

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // If cookie expired or invalid, redirect to login
      if (window.location.pathname !== "/login") {
        window.location.href = "/login"
      }
    }
    return Promise.reject(error)
  }
)

export default api